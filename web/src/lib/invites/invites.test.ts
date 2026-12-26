import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
// Storage and jobs are outside this domain: no real copies, uploads or queue in these tests.
vi.mock("@/lib/storage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...real,
    copyObject: vi.fn(async () => {}),
    deleteObject: vi.fn(async () => {}),
    createUploadUrl: vi.fn(async () => ({ url: "http://storage.test/upload", headers: {} })),
    createDownloadUrl: vi.fn(async (key: string) => `http://storage.test/${key}`),
    headObject: vi.fn(async () => ({ size: 1000, contentType: "image/webp" })),
  };
});
vi.mock("@/lib/jobs", () => ({ enqueuePhotoProcessing: vi.fn(async () => {}), enqueueSeoRefresh: vi.fn(async () => {}) }));

import { db } from "@/db";
import { auditLog, businessInvitePhotos, businessInvites, categories, destinations, guests, photoPermissions, photos, places, submissions, user } from "@/db/schema";
import type { StaffActor } from "@/lib/permissions";
import { listReview, reviewCount } from "@/lib/review";
import { copyObject, createUploadUrl } from "@/lib/storage";
import { enqueueSeoRefresh } from "@/lib/jobs";
import {
  INVITE_TTL_DAYS,
  InviteError,
  LIMITS,
  confirmBusinessPhotoUpload,
  createInvite,
  getPreview,
  listInvitesForPlace,
  markInviteHandled,
  markOpened,
  requestBusinessPhotoUpload,
  respond,
  revokeInvite,
} from "./service";
import { inviteAttentionCount, listInviteAttention } from "./attention";
import { hashToken, isTokenShaped, sameDigest } from "./token";
import { messengerUrl } from "./messages";
import { isSeoPermittedPhoto } from "@/lib/seo/photo-rights";

const run = randomUUID().slice(0, 8);
const adminId = `bi-admin-${run}`;
const modId = `bi-mod-${run}`;
const collabId = `bi-collab-${run}`;
const BASE = "http://localhost:3000";
const HERE = { lat: 9.7869, lng: 126.1563 };

let destA: string;
let destB: string;
let categoryId: string;
let guestId: string;
let otherGuestId: string;
const admin: StaffActor = { id: adminId, role: "admin", status: "active", scopedDestinationIds: [] };
let modB: StaffActor;

const who = { name: "Maria Santos", role: "owner" as const, contact: "maria@example.test" };
const tokenOf = (link: string) => link.split("/preview/")[1];

async function makePlace(name: string, opts: { status?: "pending" | "approved"; destinationId?: string } = {}) {
  const [p] = await db
    .insert(places)
    .values({
      slug: `bi-${run}-${randomUUID().slice(0, 6)}`,
      destinationId: opts.destinationId ?? destA,
      categoryId,
      name,
      nameNormalized: name.toLowerCase(),
      description: "Coffee by the sea.",
      address: "Tourism Road",
      location: { x: HERE.lng, y: HERE.lat },
      status: opts.status ?? "pending",
      createdById: adminId,
    })
    .returning();
  return p;
}

/** A processed photo (ready to approve) of the place. */
async function makePhoto(placeId: string, opts: { status?: "pending" | "approved"; credit?: string; processed?: boolean } = {}) {
  const id = randomUUID();
  const processed = opts.processed ?? true;
  const status = opts.status ?? "pending";
  const prefix = status === "approved" ? "public" : "processed";
  await db.insert(photos).values({
    id,
    placeId,
    storageKey: `originals/${placeId}/${id}`,
    variants: processed ? [{ width: 480, height: 360, key: `${prefix}/${placeId}/${id}/480.webp` }] : [],
    processedAt: processed ? new Date() : null,
    status,
    credit: opts.credit ?? "",
    submittedByStaffId: adminId,
    rightsConfirmedAt: new Date(),
  });
  return id;
}

beforeAll(async () => {
  await db.insert(user).values([
    { id: adminId, name: "Admin", email: `${adminId}@example.test`, role: "admin", status: "active" },
    { id: modId, name: "Mod", email: `${modId}@example.test`, role: "moderator", status: "active" },
    { id: collabId, name: "Collab", email: `${collabId}@example.test`, role: "collaborator", status: "active" },
  ]);
  const [a, b] = await db
    .insert(destinations)
    .values([
      { slug: `bi-a-${run}`, name: "Bi A", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: HERE.lng, y: HERE.lat } },
      { slug: `bi-b-${run}`, name: "Bi B", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: 120, y: 15 } },
    ])
    .returning();
  destA = a.id;
  destB = b.id;
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `bi-cat-${run}`, name: "Bi", plural: "Bis" }).returning({ id: categories.id });
  [{ id: guestId }, { id: otherGuestId }] = await db.insert(guests).values([{}, {}]).returning({ id: guests.id });
  modB = { id: modId, role: "moderator", status: "active", scopedDestinationIds: [destB] };
});

afterAll(async () => {
  const placeRows = await db.select({ id: places.id }).from(places).where(inArray(places.destinationId, [destA, destB]));
  const placeIds = placeRows.map((p) => p.id);
  if (placeIds.length) {
    const inviteIds = (await db.select({ id: businessInvites.id }).from(businessInvites).where(inArray(businessInvites.placeId, placeIds))).map((r) => r.id);
    const photoIds = (await db.select({ id: photos.id }).from(photos).where(inArray(photos.placeId, placeIds))).map((r) => r.id);
    const subIds = (await db.select({ id: submissions.id }).from(submissions).where(inArray(submissions.placeId, placeIds))).map((r) => r.id);
    const entities = [...placeIds, ...inviteIds, ...photoIds, ...subIds];
    await db.delete(auditLog).where(inArray(auditLog.entityId, entities));
    await db.delete(places).where(inArray(places.id, placeIds)); // invites, photos, submissions cascade
  }
  await db.delete(guests).where(inArray(guests.id, [guestId, otherGuestId]));
  await db.delete(destinations).where(inArray(destinations.id, [destA, destB]));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(user).where(inArray(user.id, [adminId, modId, collabId]));
});

describe("tokens", () => {
  it("stores only the hash; the raw token is in the link once", async () => {
    const place = await makePlace("Token Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    const token = tokenOf(created.link);
    expect(isTokenShaped(token)).toBe(true);
    expect(created.link).toBe(`${BASE}/preview/${token}`);
    expect(created.tokenHint).toBe(token.slice(-4));
    expect(created.expiresAt.getTime() - Date.now()).toBeGreaterThan((INVITE_TTL_DAYS - 1) * 86_400_000);
    const [row] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(row.tokenHash).toBe(hashToken(token));
    expect(row.tokenHash).not.toContain(token);
    expect(JSON.stringify(row)).not.toContain(token);
    expect(created.kind).toBe("ask_first");
    expect(row.kind).toBe("ask_first");
    expect(created.messages.body).toContain(created.link);
    expect(created.messages.body).toContain("nothing's public yet");
    expect((await getPreview(token)).state).toBe("open");
  });

  it("refuses malformed, wrong, expired and revoked tokens", async () => {
    expect((await getPreview("nope")).state).toBe("not_found");
    expect((await getPreview("A".repeat(43))).state).toBe("not_found");
    await expect(respond("A".repeat(43), { decision: "approve", ...who })).rejects.toMatchObject({ code: "not_found" });

    const place = await makePlace("Expiring Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    const token = tokenOf(created.link);
    await db.update(businessInvites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(businessInvites.id, created.id));
    expect((await getPreview(token)).state).toBe("expired");
    await expect(respond(token, { decision: "approve", ...who })).rejects.toMatchObject({ code: "expired" });
    const [row] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(row.status).toBe("expired");

    const again = await createInvite(admin, place.id, { baseUrl: BASE });
    await revokeInvite(admin, again.id);
    expect((await getPreview(tokenOf(again.link))).state).toBe("revoked");
    await expect(respond(tokenOf(again.link), { decision: "approve", ...who })).rejects.toMatchObject({ code: "revoked" });
  });

  it("compares digests in constant time and only when equal length", () => {
    const h = hashToken("x");
    expect(sameDigest(h, hashToken("x"))).toBe(true);
    expect(sameDigest(h, hashToken("y"))).toBe(false);
    expect(sameDigest(h, h.slice(0, 10))).toBe(false);
    expect(sameDigest("", "")).toBe(false);
  });

  it("builds Messenger links from Facebook identifiers", () => {
    expect(messengerUrl("facebook.com/yohannescafe")).toBe("https://m.me/yohannescafe");
    expect(messengerUrl("facebook.com/profile.php?id=123")).toBe("https://m.me/123");
    expect(messengerUrl(null)).toBeNull();
  });
});

describe("creating and opening", () => {
  it("keeps one active invite per place: a new one revokes the old", async () => {
    const place = await makePlace("One Link Cafe");
    const first = await createInvite(admin, place.id, { baseUrl: BASE });
    const second = await createInvite(admin, place.id, { baseUrl: BASE });
    const rows = await db.select().from(businessInvites).where(eq(businessInvites.placeId, place.id));
    expect(rows.find((r) => r.id === first.id)?.status).toBe("revoked");
    expect(rows.find((r) => r.id === second.id)?.status).toBe("sent");
    // The database backs it up.
    await expect(db.insert(businessInvites).values({ placeId: place.id, tokenHash: hashToken(randomUUID()), tokenHint: "abcd", expiresAt: new Date(Date.now() + 1e6) })).rejects.toThrow();
  });

  it("only includes the place's own, non-rejected photos", async () => {
    const place = await makePlace("Photo Pick Cafe");
    const other = await makePlace("Elsewhere Cafe");
    const foreign = await makePhoto(other.id);
    await expect(createInvite(admin, place.id, { baseUrl: BASE, photoIds: [foreign] })).rejects.toMatchObject({ code: "invalid" });
  });

  it("records the first open from the browser, once", async () => {
    const place = await makePlace("Open Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    await markOpened(tokenOf(created.link));
    await markOpened(tokenOf(created.link));
    const [row] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(row.status).toBe("opened");
    expect(row.openedAt).toBeInstanceOf(Date);
    const opens = await db.select().from(auditLog).where(and(eq(auditLog.entityId, created.id), eq(auditLog.action, "business_invite.open")));
    expect(opens).toHaveLength(1);
  });
});

describe("permissions", () => {
  it("a moderator scoped elsewhere can't create, list or revoke", async () => {
    const place = await makePlace("Scoped Cafe");
    await expect(createInvite(modB, place.id, { baseUrl: BASE })).rejects.toMatchObject({ code: "forbidden" });
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    await expect(listInvitesForPlace(modB, place.id)).rejects.toMatchObject({ code: "forbidden" });
    await expect(revokeInvite(modB, created.id)).rejects.toMatchObject({ code: "forbidden" });
    expect(await listInviteAttention(modB)).toEqual([]);

    const inB = await makePlace("B Cafe", { destinationId: destB });
    const mine = await createInvite(modB, inB.id, { baseUrl: BASE });
    expect((await listInvitesForPlace(modB, inB.id))[0].id).toBe(mine.id);
  });
});

describe("answering", () => {
  it("approve: photos published with consent and credit, place auto-published", async () => {
    const place = await makePlace("Approve Cafe");
    const p1 = await makePhoto(place.id);
    const p2 = await makePhoto(place.id, { credit: "Juan" });
    const created = await createInvite(admin, place.id, { baseUrl: BASE, photoIds: [p1, p2] });
    const token = tokenOf(created.link);

    const result = await respond(token, { decision: "approve", ...who, photos: { [p1]: true, [p2]: true } });
    expect(result).toMatchObject({ decision: "approve", published: true, photosPublished: 2, staffReview: false });

    const [after] = await db.select().from(places).where(eq(places.id, place.id));
    expect(after.status).toBe("approved");
    const ps = await db.select().from(photos).where(inArray(photos.id, [p1, p2]));
    expect(ps.every((p) => p.status === "approved")).toBe(true);
    expect(ps.find((p) => p.id === p1)?.credit).toBe("Approve Cafe");
    expect(ps.find((p) => p.id === p2)?.credit).toBe("Juan");
    const perms = await db.select().from(photoPermissions).where(inArray(photoPermissions.photoId, [p1, p2]));
    expect(perms.map((p) => [p.permission, p.inviteId])).toEqual([
      ["business_consent", created.id],
      ["business_consent", created.id],
    ]);
    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(invite).toMatchObject({ status: "approved", responderName: "Maria Santos", responderRole: "owner", responderContact: "maria@example.test", attention: [] });
    const actions = (await db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, created.id))).map((r) => r.a);
    expect(actions).toEqual(expect.arrayContaining(["business_invite.create", "business_invite.approve"]));

    // Answered: the link now shows the outcome and can't be used again.
    expect(await getPreview(token)).toMatchObject({ state: "answered", decision: "approve", published: true, photosPublished: 2 });
    await expect(respond(token, { decision: "decline", ...who })).rejects.toMatchObject({ code: "answered" });
  });

  it("approve: photos staff took from the business's socials or website become usable for search (business_consent)", async () => {
    const place = await makePlace("Upgrade Cafe");
    const fb = await makePhoto(place.id, { credit: "Upgrade Cafe on Facebook" });
    const site = await makePhoto(place.id, { credit: "Upgrade Cafe website" });
    const skipped = await makePhoto(place.id, { credit: "Upgrade Cafe on Instagram" });
    await db.update(photos).set({ source: "facebook" }).where(eq(photos.id, fb));
    await db.update(photos).set({ source: "website" }).where(eq(photos.id, site));
    await db.update(photos).set({ source: "instagram" }).where(eq(photos.id, skipped));
    const permitted = async (id: string) => {
      const [p] = await db.select().from(photos).where(eq(photos.id, id));
      const [perm] = await db.select().from(photoPermissions).where(eq(photoPermissions.photoId, id));
      return isSeoPermittedPhoto({ permission: perm?.permission ?? null, source: p.source, submittedByStaff: Boolean(p.submittedByStaffId), sourceUrl: p.sourceUrl, credit: p.credit });
    };
    expect([await permitted(fb), await permitted(site), await permitted(skipped)]).toEqual([false, false, false]);
    vi.mocked(enqueueSeoRefresh).mockClear();

    const created = await createInvite(admin, place.id, { baseUrl: BASE, photoIds: [fb, site, skipped] });
    await respond(tokenOf(created.link), { decision: "approve", ...who, photos: { [fb]: true, [site]: true, [skipped]: false } });

    // The owner's yes upgrades the ticked ones through the existing grant; the source and credit stay as staff set them.
    expect([await permitted(fb), await permitted(site), await permitted(skipped)]).toEqual([true, true, false]);
    const [after] = await db.select().from(photos).where(eq(photos.id, fb));
    expect(after).toMatchObject({ source: "facebook", credit: "Upgrade Cafe on Facebook" });
    // The permission change refreshes SEO (scores, pages, share images).
    expect(enqueueSeoRefresh).toHaveBeenCalledWith({ placeIds: [place.id] });
  });

  it("approve: an unexpected failure in a follow-up step keeps the answer, flags staff, and the business still gets success", async () => {
    const place = await makePlace("Followup Cafe");
    const photo = await makePhoto(place.id);
    const created = await createInvite(admin, place.id, { baseUrl: BASE, photoIds: [photo] });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    // Publishing the photo copies it to public/: a storage outage is not an intake or permission error.
    vi.mocked(copyObject).mockRejectedValueOnce(new Error("S3 is down for maria@example.test"));
    let result;
    try {
      result = await respond(tokenOf(created.link), { decision: "approve", ...who, photos: { [photo]: true } });
    } finally {
      errors.mockRestore();
    }
    expect(result).toMatchObject({ decision: "approve", photosPublished: 0, staffReview: true });

    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(invite).toMatchObject({ status: "approved", responderName: "Maria Santos", attention: ["followup_failed"] });
    expect(invite.attention).toContain("followup_failed");
    // The error is logged by name, never with its message (which could carry personal data).
    expect(JSON.stringify(errors.mock.calls)).not.toContain("maria@example.test");
    // The answer is the proof of consent: it was recorded even though publishing failed.
    const [perm] = await db.select().from(photoPermissions).where(eq(photoPermissions.photoId, photo));
    expect(perm).toMatchObject({ permission: "business_consent", inviteId: created.id });

    const staff = await listInviteAttention(admin, { destinationId: destA });
    expect(staff.find((a) => a.inviteId === created.id)?.reasons).toContain("followup_failed");
    const review = await listReview(admin, { destinationId: destA });
    const item = review.find((r) => r.key === `business:${created.id}`);
    expect(item?.detail).toMatch(/follow-up step failed/);
    // The audit records the decision, not who answered.
    const [audit] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, created.id), eq(auditLog.action, "business_invite.approve")));
    expect(JSON.stringify(audit.after)).not.toContain("Maria");
  });

  it("approve without auto-publish leaves the place pending and asks staff", async () => {
    const place = await makePlace("Manual Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE, autoPublish: false });
    const result = await respond(tokenOf(created.link), { decision: "approve", ...who });
    expect(result).toMatchObject({ published: false, staffReview: true });
    const [after] = await db.select().from(places).where(eq(places.id, place.id));
    expect(after.status).toBe("pending");
    const items = await listInviteAttention(admin, { destinationId: destA });
    expect(items.find((i) => i.inviteId === created.id)?.reasons).toEqual(["ready_to_publish"]);
    const review = await listReview(admin, { destinationId: destA });
    expect(review.find((r) => r.key === `business:${created.id}`)).toMatchObject({ type: "business", label: "Business reply", href: `/admin/places/${place.id}` });

    const before = await inviteAttentionCount(admin);
    const total = await reviewCount(admin);
    await markInviteHandled(admin, created.id);
    expect(await inviteAttentionCount(admin)).toBe(before - 1);
    expect(await reviewCount(admin)).toBe(total - 1);
  });

  it("partial photo approval: declined photos stay unpublished (a public one is taken down)", async () => {
    const place = await makePlace("Partial Cafe");
    const yes = await makePhoto(place.id);
    const no = await makePhoto(place.id);
    const publicNo = await makePhoto(place.id, { status: "approved" });
    const notReady = await makePhoto(place.id, { processed: false });
    const created = await createInvite(admin, place.id, { baseUrl: BASE, photoIds: [yes, no, publicNo, notReady] });
    const result = await respond(tokenOf(created.link), { decision: "approve", ...who, photos: { [yes]: true, [no]: false, [publicNo]: false, [notReady]: true } });
    expect(result.photosPublished).toBe(1);

    const ps = await db.select({ id: photos.id, status: photos.status }).from(photos).where(eq(photos.placeId, place.id));
    const status = (id: string) => ps.find((p) => p.id === id)?.status;
    expect([status(yes), status(no), status(publicNo), status(notReady)]).toEqual(["approved", "pending", "pending", "pending"]);
    const decisions = await db.select().from(businessInvitePhotos).where(eq(businessInvitePhotos.inviteId, created.id));
    expect(decisions.filter((d) => d.decision === "approved").map((d) => d.photoId).sort()).toEqual([yes, notReady].sort());
    const perms = await db.select().from(photoPermissions).where(inArray(photoPermissions.photoId, [yes, no, publicNo, notReady]));
    expect(perms.map((p) => p.photoId).sort()).toEqual([yes, notReady].sort());
    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(invite.attention).toEqual(["photos_not_ready"]);
  });

  it("approve when the asking staff member can no longer approve: publish is blocked and shows in Review", async () => {
    const place = await makePlace("Blocked Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    await db.update(user).set({ status: "disabled" }).where(eq(user.id, adminId));
    try {
      const result = await respond(tokenOf(created.link), { decision: "approve", ...who });
      expect(result).toMatchObject({ published: false, staffReview: true });
    } finally {
      await db.update(user).set({ status: "active" }).where(eq(user.id, adminId));
    }
    const [after] = await db.select().from(places).where(eq(places.id, place.id));
    expect(after.status).toBe("pending");
    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(invite.attention).toEqual(["publish_blocked"]);
  });

  it("changes: a business edit lands in Review and nothing is applied", async () => {
    const place = await makePlace("Changes Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    const token = tokenOf(created.link);
    await expect(respond(token, { decision: "changes", ...who, changes: { address: "Tourism Road" } })).rejects.toMatchObject({ code: "invalid" });

    await respond(token, { decision: "changes", ...who, note: "New hours from January", changes: { address: "Tourism Road", hours: "7am-9pm daily", phone: "0917 123 4567" } });
    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(invite.status).toBe("changes_requested");
    expect(invite.requestedChanges).toEqual({ hours: "7am-9pm daily", phone: "0917 123 4567" });
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, invite.submissionId!));
    expect(sub).toMatchObject({ kind: "edit", origin: "business", status: "pending", placeId: place.id });
    expect((sub.payload as { changes: unknown }).changes).toEqual({ hours: "7am-9pm daily", phone: "0917 123 4567" });
    const [unchanged] = await db.select().from(places).where(eq(places.id, place.id));
    expect(unchanged.hours).toBeNull();

    const review = await listReview(admin, { destinationId: destA });
    expect(review.find((r) => r.key === `submission:${sub.id}`)).toMatchObject({ type: "business", label: "Business reply" });
  });

  it("decline: a public place is hidden and staff are warned", async () => {
    // Asked first, then staff published the facts while waiting for an answer.
    const place = await makePlace("Decline Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    await db.update(places).set({ status: "approved", publishedAt: new Date() }).where(eq(places.id, place.id));
    const result = await respond(tokenOf(created.link), { decision: "decline", ...who, note: "We're private events only" });
    expect(result).toMatchObject({ decision: "decline", staffReview: true });
    const [after] = await db.select().from(places).where(eq(places.id, place.id));
    expect(after.status).toBe("hidden");
    const [summary] = await listInvitesForPlace(admin, place.id);
    expect(summary).toMatchObject({ status: "declined", note: "We're private events only", attention: ["declined"] });
    expect(summary.responder?.name).toBe("Maria Santos");
  });

  it("validates who is answering", async () => {
    const place = await makePlace("Validation Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    const token = tokenOf(created.link);
    const err = await respond(token, { decision: "approve", name: "", role: "owner", contact: "not a contact" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(InviteError);
    expect((err as InviteError).fieldErrors).toMatchObject({ name: expect.any(String), contact: expect.any(String) });
    await expect(respond(token, { decision: "approve", ...who, contact: "+63 917 123 4567" })).resolves.toMatchObject({ decision: "approve" });
  });

  it("photos our team adds after the link was made show up on it, and can be answered", async () => {
    const place = await makePlace("Early Link Cafe");
    const leftOut = await makePhoto(place.id);
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    const token = tokenOf(created.link);
    const [yes, no, unready, fromCollaborator] = [await makePhoto(place.id), await makePhoto(place.id), await makePhoto(place.id, { processed: false }), await makePhoto(place.id)];
    await db.update(photos).set({ submittedByStaffId: collabId }).where(eq(photos.id, fromCollaborator));

    const shown = async () => {
      const p = await getPreview(token);
      return p.state === "open" ? p.photos.map((x) => x.id).sort() : p.state;
    };
    expect(await shown()).toEqual([yes, no].sort());
    for (const id of [leftOut, unready, fromCollaborator]) {
      await expect(respond(token, { decision: "approve", ...who, photos: { [id]: true } })).rejects.toMatchObject({ code: "invalid" });
    }

    const arrivedMeanwhile = await makePhoto(place.id, { status: "approved" });
    await respond(token, { decision: "approve", ...who, photos: { [yes]: true, [no]: false } });
    const rows = await db.select().from(photos).where(eq(photos.placeId, place.id));
    const status = (id: string) => rows.find((r) => r.id === id)?.status;
    expect([yes, no, leftOut, fromCollaborator, arrivedMeanwhile].map(status)).toEqual(["approved", "pending", "pending", "pending", "approved"]);
    const perms = await db.select().from(photoPermissions).where(inArray(photoPermissions.photoId, rows.map((r) => r.id)));
    expect(perms.map((p) => p.photoId)).toEqual([yes]);
  });

  it("rejects photos that weren't part of the preview", async () => {
    const place = await makePlace("Unknown Photo Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    await expect(respond(tokenOf(created.link), { decision: "approve", ...who, photos: { [randomUUID()]: true } })).rejects.toMatchObject({ code: "invalid" });
  });

  it("rate-limits answers per link", async () => {
    const place = await makePlace("Limit Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    const token = tokenOf(created.link);
    await respond(token, { decision: "decline", ...who });
    const codes: string[] = [];
    for (let i = 0; i < LIMITS.respondPerTokenPerHour; i++) codes.push(await respond(token, { decision: "decline", ...who }).then(() => "ok", (e: InviteError) => e.code));
    expect(codes.slice(0, -1).every((c) => c === "answered")).toBe(true);
    expect(codes.at(-1)).toBe("rate_limited");
  });
});

describe("business photo uploads", () => {
  it("land pending, credited to the business, with consent, and only the uploader can confirm", async () => {
    const place = await makePlace("Upload Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    const token = tokenOf(created.link);
    await expect(requestBusinessPhotoUpload(token, { contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: false }, guestId)).rejects.toMatchObject({ code: "rights_required" });

    const req = await requestBusinessPhotoUpload(token, { contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true }, guestId);
    const [photo] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(photo).toMatchObject({ placeId: place.id, status: "pending", credit: "Upload Cafe", source: "owner_sent", submittedByGuestId: guestId });
    const [perm] = await db.select().from(photoPermissions).where(eq(photoPermissions.photoId, req.photoId));
    expect(perm).toMatchObject({ permission: "business_consent", inviteId: created.id });

    await expect(confirmBusinessPhotoUpload(token, req.photoId, otherGuestId)).rejects.toMatchObject({ code: "photo_not_found" });
    await expect(confirmBusinessPhotoUpload(token, req.photoId, guestId)).resolves.toBeUndefined();

    const preview = await getPreview(token);
    expect(preview.state === "open" && preview.uploads.map((u) => u.id)).toEqual([req.photoId]);
    const review = await listReview(admin, { destinationId: destA });
    expect(review.find((r) => r.key === `photo:${req.photoId}`)).toMatchObject({ type: "business", label: "Business reply" });

    // Uploaded photos aren't part of the business's photo choices, and approving doesn't publish them.
    await respond(token, { decision: "approve", ...who });
    const [still] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(still.status).toBe("pending");
    await expect(requestBusinessPhotoUpload(token, { contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true }, guestId)).rejects.toMatchObject({ code: "answered" });
  });

  it("leave no orphan photo when the link closes before the upload is linked", async () => {
    const place = await makePlace("Orphan Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    vi.mocked(createUploadUrl).mockImplementationOnce(async () => {
      await db.update(businessInvites).set({ status: "revoked" }).where(eq(businessInvites.id, created.id)); // answered or withdrawn meanwhile
      return { url: "http://storage.test/upload", headers: {} };
    });
    await expect(requestBusinessPhotoUpload(tokenOf(created.link), { contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true }, guestId)).rejects.toMatchObject({ code: "revoked" });
    expect(await db.select({ id: photos.id }).from(photos).where(eq(photos.placeId, place.id))).toEqual([]);
    expect(await db.select().from(businessInvitePhotos).where(eq(businessInvitePhotos.inviteId, created.id))).toEqual([]);
  });

  it("are rate-limited per link", async () => {
    const place = await makePlace("Upload Limit Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    const token = tokenOf(created.link);
    const codes: string[] = [];
    for (let i = 0; i <= LIMITS.uploadsPerTokenPerDay; i++) {
      codes.push(await requestBusinessPhotoUpload(token, { contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true }, guestId).then(() => "ok", (e: InviteError) => e.code));
    }
    expect(codes.filter((c) => c === "ok")).toHaveLength(LIMITS.uploadsPerTokenPerDay);
    expect(codes.at(-1)).toBe("rate_limited");
  });
});

describe("scenarios: Ask first and Already published", () => {
  const placeRow = async (id: string) => (await db.select().from(places).where(eq(places.id, id)))[0];
  const actionsOf = async (id: string) => (await db.select({ a: auditLog.action, actorType: auditLog.actorType }).from(auditLog).where(eq(auditLog.entityId, id)));

  it("Already published is only for live places; Ask first only for places that aren't live", async () => {
    const pending = await makePlace("Not Live Cafe");
    await expect(createInvite(admin, pending.id, { baseUrl: BASE, kind: "published" })).rejects.toMatchObject({ code: "place_unavailable" });
    const hidden = await makePlace("Hidden Cafe", { status: "approved" });
    await db.update(places).set({ status: "hidden" }).where(eq(places.id, hidden.id));
    await expect(createInvite(admin, hidden.id, { baseUrl: BASE, kind: "published" })).rejects.toMatchObject({ code: "place_unavailable" });
    // A hidden place isn't public: asking first is fine.
    await expect(createInvite(admin, hidden.id, { baseUrl: BASE, kind: "ask_first" })).resolves.toMatchObject({ kind: "ask_first" });

    const live = await makePlace("Live Cafe", { status: "approved" });
    // Ask first would promise "nothing's public yet".
    await expect(createInvite(admin, live.id, { baseUrl: BASE })).rejects.toMatchObject({ code: "place_unavailable" });
    await expect(createInvite(admin, live.id, { baseUrl: BASE, kind: "ask_first" })).rejects.toMatchObject({ code: "place_unavailable" });
    await expect(createInvite(admin, live.id, { baseUrl: BASE, kind: "nope" as never })).rejects.toMatchObject({ code: "invalid" });

    const created = await createInvite(admin, live.id, { baseUrl: BASE, kind: "published", autoPublish: true });
    const [row] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(row).toMatchObject({ kind: "published", autoPublish: false });
    expect(created.messages.subject).toBe("We've added Live Cafe to our list");
    expect(created.messages.body).toContain(`so we've added it: ${created.link}`);
    expect(created.messages.body).toContain("around Bi A"); // no neighbourhood or area: the city
    const [audit] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, created.id), eq(auditLog.action, "business_invite.create")));
    expect(audit.after).toMatchObject({ kind: "published" });

    const preview = await getPreview(tokenOf(created.link));
    expect(preview).toMatchObject({ state: "open", kind: "published", autoPublish: false, liveUrl: `/bi-a-${run}/${live.slug}` });
    expect((await listInvitesForPlace(admin, live.id))[0].kind).toBe("published");
  });

  it("Already published: approve by the owner makes it Owner verified and keeps it live", async () => {
    const place = await makePlace("Live Approve Cafe", { status: "approved" });
    const photo = await makePhoto(place.id, { status: "approved", credit: "Facebook Page" });
    const created = await createInvite(admin, place.id, { baseUrl: BASE, kind: "published", photoIds: [photo] });
    const result = await respond(tokenOf(created.link), { decision: "approve", ...who, photos: { [photo]: true } });
    expect(result).toMatchObject({ decision: "approve", published: false, staffReview: false });
    const row = await placeRow(place.id);
    expect(row).toMatchObject({ status: "approved", ownerVerifiedInviteId: created.id });
    const [perm] = await db.select().from(photoPermissions).where(eq(photoPermissions.photoId, photo));
    expect(perm).toMatchObject({ permission: "business_consent", inviteId: created.id });
    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(invite.attention).toEqual([]);
    expect(await getPreview(tokenOf(created.link))).toMatchObject({ state: "answered", kind: "published", decision: "approve" });
  });

  it("Already published: staff of the business can approve, but that doesn't verify", async () => {
    const place = await makePlace("Live Staff Cafe", { status: "approved" });
    const created = await createInvite(admin, place.id, { baseUrl: BASE, kind: "published" });
    await respond(tokenOf(created.link), { decision: "approve", ...who, role: "staff_of_business" });
    expect((await placeRow(place.id)).ownerVerifiedAt).toBeNull();
  });

  it("Already published: suggested changes go to Review like Ask first, and the page stays up", async () => {
    const place = await makePlace("Live Changes Cafe", { status: "approved" });
    const created = await createInvite(admin, place.id, { baseUrl: BASE, kind: "published" });
    await respond(tokenOf(created.link), { decision: "changes", ...who, changes: { hours: "8am-6pm" } });
    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    const [sub] = await db.select().from(submissions).where(eq(submissions.id, invite.submissionId!));
    expect(sub).toMatchObject({ kind: "edit", origin: "business", status: "pending" });
    expect((await placeRow(place.id)).status).toBe("approved");
  });

  it("Already published: take it down hides the place at once, clears Owner verified, refreshes SEO, tells staff, and is idempotent", async () => {
    const place = await makePlace("Take Down Cafe", { status: "approved" });
    const first = await createInvite(admin, place.id, { baseUrl: BASE, kind: "published" });
    await respond(tokenOf(first.link), { decision: "approve", ...who });
    expect((await placeRow(place.id)).ownerVerifiedAt).toBeInstanceOf(Date);

    const created = await createInvite(admin, place.id, { baseUrl: BASE, kind: "published" });
    const token = tokenOf(created.link);
    vi.mocked(enqueueSeoRefresh).mockClear();
    // No waiting for staff: even when the staff member who sent it can't act any more.
    await db.update(user).set({ status: "disabled" }).where(eq(user.id, adminId));
    let result;
    try {
      result = await respond(token, { decision: "decline", ...who, note: "Too busy for more people right now" });
    } finally {
      await db.update(user).set({ status: "active" }).where(eq(user.id, adminId));
    }
    expect(result).toMatchObject({ decision: "decline", published: false, staffReview: true });

    const row = await placeRow(place.id);
    expect(row).toMatchObject({ status: "hidden", ownerVerifiedAt: null, ownerVerifiedInviteId: null });
    expect(vi.mocked(enqueueSeoRefresh)).toHaveBeenCalledWith({ placeIds: [place.id] });

    const placeAudit = await db.select().from(auditLog).where(eq(auditLog.entityId, place.id));
    const hide = placeAudit.find((a) => a.action === "place.hide");
    expect(hide).toMatchObject({ actorType: "system" });
    expect(hide?.after).toMatchObject({ status: "hidden" });
    expect(placeAudit.find((a) => a.action === "place.owner_unverify")?.after).toMatchObject({ reason: "business_take_down" });
    const inviteAudit = await actionsOf(created.id);
    expect(inviteAudit.map((a) => a.a)).toContain("business_invite.take_down");
    expect(inviteAudit.map((a) => a.a)).not.toContain("business_invite.decline");

    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(invite).toMatchObject({ status: "declined", attention: ["taken_down"], responseNote: "Too busy for more people right now" });
    const review = await listReview(admin, { destinationId: destA });
    expect(review.find((r) => r.key === `business:${created.id}`)).toMatchObject({ type: "business", label: "Business reply", detail: expect.stringMatching(/took its live page down/) });
    expect(await getPreview(token)).toMatchObject({ state: "answered", kind: "published", decision: "decline", published: false });

    // Again (double tap, retry): same answer, nothing new written or queued.
    const auditCount = (await db.select().from(auditLog).where(inArray(auditLog.entityId, [place.id, created.id]))).length;
    vi.mocked(enqueueSeoRefresh).mockClear();
    await expect(respond(token, { decision: "decline", ...who })).resolves.toMatchObject({ decision: "decline", published: false });
    expect((await db.select().from(auditLog).where(inArray(auditLog.entityId, [place.id, created.id]))).length).toBe(auditCount);
    expect(vi.mocked(enqueueSeoRefresh)).not.toHaveBeenCalled();
    expect((await placeRow(place.id)).status).toBe("hidden");
    // Any other answer on the closed link is still refused.
    await expect(respond(token, { decision: "approve", ...who })).rejects.toMatchObject({ code: "answered" });
  });

  it("Ask first: decline on a place that isn't public stays as today (no hide, 'declined' to-do)", async () => {
    const place = await makePlace("Ask Decline Cafe");
    const created = await createInvite(admin, place.id, { baseUrl: BASE });
    await respond(tokenOf(created.link), { decision: "decline", ...who });
    expect((await placeRow(place.id)).status).toBe("pending");
    const [invite] = await db.select().from(businessInvites).where(eq(businessInvites.id, created.id));
    expect(invite).toMatchObject({ kind: "ask_first", status: "declined", attention: ["declined"] });
    expect((await actionsOf(created.id)).map((a) => a.a)).toContain("business_invite.decline");
    // A second decline on an Ask first link is refused as answered, as before.
    await expect(respond(tokenOf(created.link), { decision: "decline", ...who })).rejects.toMatchObject({ code: "answered" });
  });
});
