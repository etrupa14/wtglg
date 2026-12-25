import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, like, not, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, session, user, verification } from "@/db/schema";
import type { Mail } from "@/lib/mail";

const sent: Mail[] = [];
const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock("@/lib/mail", () => ({ sendMail }));
const deliver = async (m: Mail) => void sent.push(m);
sendMail.mockImplementation(deliver);

const { auth } = await import("./server");
const { requestSignInLink, signInIpAllowed } = await import("./link");
const { changeRole, inviteStaff, setDisabled } = await import("./staff-admin");

const RUN = `t${Date.now().toString(36)}`;
const addr = (n: string) => `${n}.${RUN}@wtglg-test.dev`;
const base = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
const headers = () => new Headers({ origin: base });

async function seed(email: string, over: Partial<typeof user.$inferInsert> = {}) {
  const id = crypto.randomUUID();
  await db.insert(user).values({ id, email, name: "Test Person", ...over });
  return id;
}

/** Ask for a link and drain the (fire-and-forget) email. */
async function request(email: string) {
  sent.length = 0;
  await requestSignInLink(email, headers());
  await vi.waitFor(() => undefined, { timeout: 50 }).catch(() => undefined);
  await new Promise((r) => setTimeout(r, 30));
  return sent.filter((m) => m.to === email);
}

async function clickLink(mail: Mail) {
  const url = /https?:\/\/\S+magic-link\/verify\S+/.exec(mail.text)![0];
  return auth.handler(new Request(url, { headers: { origin: base } }));
}

const row = (email: string) => db.query.user.findFirst({ where: eq(user.email, email) });

afterAll(async () => {
  const rows = await db.select({ id: user.id }).from(user).where(like(user.email, `%.${RUN}@wtglg-test.dev`));
  const ids = rows.map((r) => r.id);
  if (ids.length) await db.delete(auditLog).where(inArray(auditLog.entityId, ids));
  await db.delete(user).where(like(user.email, `%.${RUN}@wtglg-test.dev`));
});

beforeEach(() => {
  sent.length = 0;
});

describe("sign-in access rule", () => {
  it("sends nothing and creates nothing for an unknown email (and does not throw)", async () => {
    const email = addr("stranger");
    await expect(requestSignInLink(email, headers())).resolves.toBeUndefined();
    await new Promise((r) => setTimeout(r, 30));
    expect(sent.filter((m) => m.to === email)).toHaveLength(0);
    expect(await row(email)).toBeUndefined();
  });

  it("gives the same answer to the HTTP endpoint for staff and non-staff", async () => {
    const staffEmail = addr("known");
    await seed(staffEmail, { status: "active" });
    const post = (email: string) =>
      auth.handler(
        new Request(`${base}/api/auth/sign-in/magic-link`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: base },
          body: JSON.stringify({ email }),
        }),
      );
    const [a, b] = [await post(staffEmail), await post(addr("nobody"))];
    expect(a.status).toBe(b.status);
    expect(await a.json()).toEqual(await b.json());
  });

  it("emails a link to active staff and the link signs them in", async () => {
    const email = addr("active");
    const id = await seed(email, { status: "active", emailVerified: true });
    const mails = await request(email);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toMatch(/sign-in/i);
    const res = await clickLink(mails[0]);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("/admin");
    expect(res.headers.get("set-cookie")).toMatch(/session_token/);
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(1);
  });

  it("activates an invited account on first sign-in", async () => {
    const email = addr("invitee");
    await seed(email, { status: "invited" });
    const mails = await request(email);
    expect(mails[0].subject).toMatch(/invited/i);
    await clickLink(mails[0]);
    const after = await row(email);
    expect(after?.status).toBe("active");
    expect(after?.emailVerified).toBe(true);
  });

  it("does not email disabled staff", async () => {
    const email = addr("disabled");
    await seed(email, { status: "disabled" });
    expect(await request(email)).toHaveLength(0);
  });

  it("refuses a session for staff disabled after the link was issued", async () => {
    const email = addr("late");
    const id = await seed(email, { status: "active", emailVerified: true });
    const [mail] = await request(email);
    await db.update(user).set({ status: "disabled" }).where(eq(user.id, id));
    const res = await clickLink(mail);
    expect(res.headers.get("set-cookie") ?? "").not.toMatch(/session_token=[^;]+/);
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(0);
  });

  it("matches emails case-insensitively", async () => {
    const email = addr("casey");
    await seed(email, { status: "active", emailVerified: true });
    await requestSignInLink(email.toUpperCase(), headers());
    await new Promise((r) => setTimeout(r, 30));
    expect(sent.filter((m) => m.to === email)).toHaveLength(1);
  });

  describe("bootstrap admin", () => {
    const original = process.env.ADMIN_EMAIL;
    afterAll(() => {
      process.env.ADMIN_EMAIL = original;
    });

    it("creates the first admin from ADMIN_EMAIL only when no admin exists", async () => {
      const email = addr("boss");
      process.env.ADMIN_EMAIL = email;
      const admins = await db.select({ id: user.id }).from(user).where(eq(user.role, "admin"));
      const mails = await request(email);
      const created = await row(email);
      if (admins.length === 0) {
        expect(created).toMatchObject({ role: "admin", status: "active" });
        expect(mails).toHaveLength(1);
      } else {
        // The shared dev DB already has an admin: bootstrap must refuse.
        expect(created).toBeUndefined();
        expect(mails).toHaveLength(0);
      }
    });

    it("never bootstraps an email that is not ADMIN_EMAIL", async () => {
      process.env.ADMIN_EMAIL = addr("somebody-else");
      const email = addr("impostor");
      expect(await request(email)).toHaveLength(0);
      expect(await row(email)).toBeUndefined();
    });
  });
});

describe("staff management", () => {
  async function actor(role: "admin" | "moderator" = "admin") {
    const id = await seed(addr(`actor-${crypto.randomUUID().slice(0, 6)}`), { role, status: "active", emailVerified: true });
    return { id, role, status: "active" as const, scopedDestinationIds: [] };
  }

  it("invites staff as invited, records who invited, and audits", async () => {
    const admin = await actor();
    const email = addr("new");
    const res = await inviteStaff(admin, { email: email.toUpperCase(), name: "New Person", role: "moderator" });
    expect(res.ok).toBe(true);
    const created = await row(email);
    expect(created).toMatchObject({ status: "invited", role: "moderator", invitedById: admin.id });
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, created!.id));
    expect(audit.map((a) => a.action)).toEqual(["staff.invite"]);
    expect(audit[0].actorId).toBe(admin.id);
  });

  it("rejects duplicate invites and non-admin actors", async () => {
    const admin = await actor();
    const mod = await actor("moderator");
    const email = addr("dupe");
    await inviteStaff(admin, { email, name: "A", role: "moderator" });
    expect(await inviteStaff(admin, { email, name: "B", role: "admin" })).toMatchObject({ ok: false, field: "email" });
    expect(await inviteStaff(mod, { email: addr("x"), name: "X", role: "admin" })).toMatchObject({ ok: false });
    expect(await row(addr("x"))).toBeUndefined();
  });

  it("changes roles with an audit entry, but not your own", async () => {
    const admin = await actor();
    const target = await seed(addr("target"), { status: "active" });
    expect((await changeRole(admin, target, "admin")).ok).toBe(true);
    expect((await row(addr("target")))?.role).toBe("admin");
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, target));
    expect(audit[0]).toMatchObject({ action: "staff.role_change", before: { role: "moderator" }, after: { role: "admin" } });
    expect(await changeRole(admin, admin.id, "moderator")).toMatchObject({ ok: false });
  });

  it("disables (ending sessions) and re-enables, but never yourself", async () => {
    const admin = await actor();
    const target = await seed(addr("victim"), { status: "active", emailVerified: true });
    await db.insert(session).values({ id: crypto.randomUUID(), token: `tok-${RUN}-${target}`, userId: target, expiresAt: new Date(Date.now() + 1e6) });

    expect((await setDisabled(admin, target, true)).ok).toBe(true);
    expect((await row(addr("victim")))?.status).toBe("disabled");
    expect(await db.select().from(session).where(eq(session.userId, target))).toHaveLength(0);

    expect((await setDisabled(admin, target, false)).ok).toBe(true);
    expect((await row(addr("victim")))?.status).toBe("active");

    expect(await setDisabled(admin, admin.id, true)).toMatchObject({ ok: false });
    expect((await db.query.user.findFirst({ where: eq(user.id, admin.id) }))?.status).toBe("active");
  });

  it("re-enabling someone who never signed in returns them to invited", async () => {
    const admin = await actor();
    const target = await seed(addr("never"), { status: "invited" });
    await setDisabled(admin, target, true);
    await setDisabled(admin, target, false);
    expect((await row(addr("never")))?.status).toBe("invited");
  });

  it("never leaves the team without an active admin", async () => {
    const [{ count: others }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(user)
      .where(and(eq(user.role, "admin"), eq(user.status, "active"), not(like(user.email, `%.${RUN}@wtglg-test.dev`))));
    // A stale actor (disabled elsewhere since it loaded) must not be able to remove the last admin.
    const stale = { id: await seed(addr("stale"), { role: "admin", status: "disabled" }), role: "admin" as const, status: "active" as const, scopedDestinationIds: [] };
    const lastOne = await seed(addr("last"), { role: "admin", status: "active", emailVerified: true });
    const backup = await seed(addr("backup"), { role: "admin", status: "active", emailVerified: true });

    // Two active test admins: demoting or disabling one is fine.
    expect((await changeRole(stale, backup, "moderator")).ok).toBe(true);
    expect((await row(addr("backup")))?.role).toBe("moderator");
    expect((await changeRole(stale, backup, "admin")).ok).toBe(true);
    expect((await setDisabled(stale, backup, true)).ok).toBe(true);

    // Earlier tests in this run left active admins of their own (actors, the bootstrap admin); retire them so
    // `lastOne` really is the last active admin whenever no admin from outside this run exists.
    await db
      .update(user)
      .set({ status: "disabled" })
      .where(and(eq(user.role, "admin"), eq(user.status, "active"), like(user.email, `%.${RUN}@wtglg-test.dev`), not(inArray(user.id, [lastOne]))));

    if (others === 0) {
      // `lastOne` is now the only active admin in the database. (On a shared dev DB with other
      // admins this part cannot hold; CI starts from an empty table.)
      expect(await changeRole(stale, lastOne, "moderator")).toMatchObject({ ok: false, error: expect.stringContaining("at least one active admin") });
      expect(await setDisabled(stale, lastOne, true)).toMatchObject({ ok: false, error: expect.stringContaining("at least one active admin") });
      expect(await row(addr("last"))).toMatchObject({ role: "admin", status: "active" });
    }
    // Re-enabling and non-admin targets are never blocked.
    expect((await setDisabled(stale, backup, false)).ok).toBe(true);
    expect((await changeRole(stale, lastOne, "moderator")).ok).toBe(true);
  });

  it("refuses moderators for every operation", async () => {
    const mod = await actor("moderator");
    const target = await seed(addr("safe"), { status: "active" });
    expect((await changeRole(mod, target, "admin")).ok).toBe(false);
    expect((await setDisabled(mod, target, true)).ok).toBe(false);
    expect((await row(addr("safe")))).toMatchObject({ role: "moderator", status: "active" });
  });
});

describe("auth surface", () => {
  it("404s endpoints the app does not use, keeps the ones it does", async () => {
    const call = (path: string, method = "GET") =>
      auth.handler(new Request(`${base}/api/auth${path}`, { method, headers: { origin: base, "content-type": "application/json" }, body: method === "POST" ? "{}" : undefined }));
    for (const path of ["/list-sessions", "/list-accounts", "/revoke-sessions", "/update-user", "/delete-user", "/change-email", "/sign-up/email", "/request-password-reset"]) {
      expect((await call(path, path === "/list-sessions" || path === "/list-accounts" ? "GET" : "POST")).status, path).toBe(404);
    }
    expect((await call("/get-session")).status).toBe(200);
    expect((await call("/ok")).status).toBe(200);
  });

  it("stores only a hash of the magic-link token", async () => {
    const email = addr("hashed");
    await seed(email, { status: "active" });
    const [mail] = await request(email);
    const token = /token=([^&\s]+)/.exec(mail.text)![1];
    const rows = await db.select().from(verification);
    expect(rows.some((r) => r.identifier.includes(token))).toBe(false);
    expect(rows.some((r) => r.identifier.startsWith("magic-link:"))).toBe(true);
    expect((await clickLink(mail)).status).toBe(302); // the emailed (plain) token still verifies
  });
});

describe("sign-in throttling", () => {
  it("sends at most 5 links per hour to one address, silently", async () => {
    const email = addr("flooded");
    await seed(email, { status: "active" });
    sent.length = 0;
    for (let i = 0; i < 7; i++) await expect(requestSignInLink(email, headers())).resolves.toBeUndefined();
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.filter((m) => m.to === email)).toHaveLength(5);
  });

  it("limits the sign-in form to 10 requests per 10 minutes per client IP", () => {
    const from = (ip: string) => new Headers({ "x-forwarded-for": `${ip}, 10.0.0.1` });
    const ip = `198.51.100.${Date.now() % 250}`;
    for (let i = 0; i < 10; i++) expect(signInIpAllowed(from(ip))).toBe(true);
    expect(signInIpAllowed(from(ip))).toBe(false);
    expect(signInIpAllowed(from("203.0.113.250"))).toBe(true); // other clients are unaffected
  });
});

describe("email delivery failures", () => {
  it("surfaces an SMTP failure for invites but not for ordinary sign-in requests", async () => {
    const email = addr("smtpdown");
    await seed(email, { status: "invited" });
    sendMail.mockRejectedValue(new Error("smtp unreachable"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(requestSignInLink(email, headers(), { awaitSend: true })).rejects.toThrow();
      // Same failure on a plain sign-in request: logged, never shown (keeps the response identical for everyone).
      await expect(requestSignInLink(email, headers())).resolves.toBeUndefined();
      await new Promise((r) => setTimeout(r, 30));
      expect(error).toHaveBeenCalled();
    } finally {
      error.mockRestore();
      sendMail.mockReset();
      sendMail.mockImplementation(deliver);
    }
  });
});
