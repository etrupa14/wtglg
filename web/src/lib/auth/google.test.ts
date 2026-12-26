import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray, like } from "drizzle-orm";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

vi.hoisted(() => {
  process.env.GOOGLE_CLIENT_ID = "test-client";
  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
});
vi.mock("@/lib/mail", () => ({ sendMail: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { db } from "@/db";
import { account, auditLog, categories, destinations, guests, places, session, submissions, user } from "@/db/schema";
import { listSuggesters } from "@/lib/guests/suggesters";
import type { StaffActor } from "@/lib/permissions";
import { approveSubmission, submitNewPlace } from "@/lib/submissions";
import { googleConfig } from "./google";
import { auth } from "./server";
import { inviteStaff } from "./staff-admin";

const RUN = `g${Date.now().toString(36)}`;
const addr = (n: string) => `${n}.${RUN}@wtglg-test.dev`;
const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const admin: StaffActor = { id: `admin-${RUN}`, role: "admin", status: "active", scopedDestinationIds: [] };
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let profile: { sub: string; email: string; email_verified: boolean };

beforeAll(async () => {
  keys = await generateKeyPair("RS256", { extractable: true });
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/certs")) return Response.json({ keys: [jwk] });
    if (!url.startsWith("https://oauth2.googleapis.com/token")) throw new Error(`unexpected call to ${url}`);
    const id_token = await new SignJWT({ ...profile, name: "From Google", picture: "https://example.test/me.png" })
      .setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer("https://accounts.google.com").setAudience("test-client").setIssuedAt().setExpirationTime("1h").sign(keys.privateKey);
    return Response.json({ access_token: "ya29.secret", refresh_token: "refresh", id_token, token_type: "Bearer", expires_in: 3600, scope: "openid email profile" });
  });
  await db.insert(user).values({ id: admin.id, email: addr("boss"), name: "Boss", role: "admin", status: "active" });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  const ids = (await db.select({ id: user.id }).from(user).where(like(user.email, `%.${RUN}@wtglg-test.dev`))).map((u) => u.id);
  await db.delete(auditLog).where(inArray(auditLog.entityId, ids));
  await db.delete(user).where(inArray(user.id, ids));
});

beforeEach(() => {
  profile = { sub: crypto.randomUUID(), email: "", email_verified: true };
});

/** The whole round trip: start, then Google sends the browser back. Returns where they land and whether they're signed in. */
async function google(email: string, over: Partial<typeof profile> = {}) {
  profile = { ...profile, email, ...over };
  const start = await auth.api.signInSocial({
    body: { provider: "google", callbackURL: "/admin", errorCallbackURL: "/admin/sign-in", disableRedirect: true },
    headers: new Headers({ origin: base }),
    asResponse: true,
  });
  const { url } = (await start.json()) as { url: string };
  const cookie = start.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const back = await auth.handler(new Request(`${base}/api/auth/callback/google?code=abc&state=${new URL(url).searchParams.get("state")}`, { headers: { cookie } }));
  return { to: back.headers.get("location") ?? "", signedIn: back.headers.getSetCookie().some((c) => /session_token=[^;]+/.test(c) && !/Max-Age=0/i.test(c)) };
}
const row = (email: string) => db.query.user.findFirst({ where: eq(user.email, email) });

describe("Continue with Google", () => {
  it("lets in someone who was invited, activates them, and keeps no Google tokens", async () => {
    const email = addr("ana");
    await inviteStaff(admin, { email, name: "Ana", role: "collaborator" });
    expect(await google(email)).toMatchObject({ to: expect.stringMatching(/\/admin$/), signedIn: true });
    const ana = await row(email);
    expect(ana).toMatchObject({ status: "active", role: "collaborator", name: "Ana", emailVerified: true });
    const [linked] = await db.select().from(account).where(eq(account.userId, ana!.id));
    expect(linked).toMatchObject({ providerId: "google", accessToken: null, refreshToken: null, idToken: null });
    // And again, now that the account is linked.
    expect((await google(email)).signedIn).toBe(true);
    const [after] = await db.select().from(account).where(eq(account.userId, ana!.id));
    expect(after).toMatchObject({ accessToken: null, refreshToken: null, idToken: null });
  });

  it("turns away someone who wasn't invited, and creates nothing", async () => {
    const res = await google(addr("stranger"));
    expect(res).toMatchObject({ signedIn: false, to: expect.stringContaining("/admin/sign-in?error=signup_disabled") });
    expect(await row(addr("stranger"))).toBeUndefined();
  });

  it("turns away an email Google hasn't verified", async () => {
    const email = addr("unverified");
    await inviteStaff(admin, { email, name: "U", role: "moderator" });
    expect(await google(email, { email_verified: false })).toMatchObject({ signedIn: false, to: expect.stringContaining("error=account_not_linked") });
    expect(await row(email)).toMatchObject({ status: "invited" });
  });

  it("keeps a disabled person out", async () => {
    const email = addr("blocked");
    await db.insert(user).values({ id: `blocked-${RUN}`, email, name: "B", status: "disabled", emailVerified: true });
    const res = await google(email);
    expect(res).toMatchObject({ signedIn: false, to: expect.stringContaining("/admin/sign-in?error=") });
    expect(await db.select().from(session).where(eq(session.userId, `blocked-${RUN}`))).toHaveLength(0);
  });

  it("can't be started over HTTP, only from our sign-in page", async () => {
    const res = await auth.handler(new Request(`${base}/api/auth/sign-in/social`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify({ provider: "google" }) }));
    expect(res.status).toBe(404);
  });

  it("needs both keys", () => {
    expect(googleConfig({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: " " })).toBeNull();
    expect(googleConfig({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b" })).toEqual({ clientId: "a", clientSecret: "b" });
  });
});

describe("from suggesting to collaborating", () => {
  it("lists who suggested places, and an invite makes their approved places theirs", async () => {
    const email = addr("kape");
    const [d] = await db.insert(destinations).values({ slug: RUN, name: "G", kind: "city", province: "T", islandGroup: "Luzon", isActive: true, center: { x: 121, y: 14 } }).returning();
    const [c] = await db.insert(categories).values({ slug: RUN, name: "G", plural: "Gs" }).returning();
    const [phone, laptop] = await db.insert(guests).values([{ nickname: "Kape Lord", email }, { email }]).returning();
    const placeIds: string[] = [];
    try {
      const suggest = async (guestId: string, name: string, lat: number) => {
        await submitNewPlace({ name, destinationId: d.id, categoryId: c.id, location: `${lat}, 121.07`, why: "Quiet, and the coffee is properly good here." }, guestId);
        const [s] = await db.select().from(submissions).where(eq(submissions.guestId, guestId));
        return s.id;
      };
      const before = await suggest(phone.id, "Before Cafe", 14.51);
      const later = await suggest(laptop.id, "Later Cafe", 14.59);
      placeIds.push((await approveSubmission(before, admin)).placeId!);
      expect((await listSuggesters(1000)).find((s) => s.email === email)).toEqual({ email, nickname: "Kape Lord", suggested: 2, approved: 1 });

      const invited = await inviteStaff(admin, { email, name: "Kape Lord", role: "collaborator" });
      expect(invited.ok).toBe(true);
      expect((await listSuggesters(1000)).some((s) => s.email === email)).toBe(false);
      placeIds.push((await approveSubmission(later, admin)).placeId!);
      const owners = await db.select({ by: places.createdById }).from(places).where(inArray(places.id, placeIds));
      expect(owners).toEqual([{ by: invited.ok && invited.id }, { by: invited.ok && invited.id }]);
    } finally {
      await db.delete(submissions).where(inArray(submissions.guestId, [phone.id, laptop.id]));
      await db.delete(auditLog).where(inArray(auditLog.entityId, placeIds));
      await db.delete(places).where(eq(places.destinationId, d.id));
      await db.delete(guests).where(inArray(guests.id, [phone.id, laptop.id]));
      await db.delete(categories).where(eq(categories.id, c.id));
      await db.delete(destinations).where(eq(destinations.id, d.id));
    }
  });
});
