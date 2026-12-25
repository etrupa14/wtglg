import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, businessInvites, categories, destinations, guests, photoPermissions, photos, places, plans, submissions, user } from "@/db/schema";
import { LEGAL } from "@/lib/legal";
import { deleteObject, headObject, putObject } from "@/lib/storage";
import { monthsBefore, runRetention } from "./retention";

const run = randomUUID().slice(0, 8);
const adminId = `ret-admin-${run}`;
const NOW = new Date();
const ago = (months: number) => monthsBefore(NOW, months);
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

let destId: string;
let categoryId: string;
const placeIds: string[] = [];
const guestIds: string[] = [];
const photoIds: string[] = [];
const keys: string[] = [];

async function makePlace(status: "approved" | "hidden" | "pending", updatedAt: Date) {
  const [p] = await db
    .insert(places)
    .values({
      slug: `ret-${run}-${randomUUID().slice(0, 6)}`,
      destinationId: destId,
      categoryId,
      name: "Retention Cafe",
      nameNormalized: "retention cafe",
      location: { x: 126.15, y: 9.78 },
      status,
      createdById: adminId,
      createdAt: updatedAt,
      updatedAt,
    })
    .returning();
  placeIds.push(p.id);
  return p;
}

async function makePhoto(placeId: string, over: Partial<typeof photos.$inferInsert> = {}) {
  const id = randomUUID();
  const storageKey = `originals/${placeId}/${id}`;
  keys.push(storageKey);
  await db.insert(photos).values({ id, placeId, storageKey, rightsConfirmedAt: new Date(), submittedByStaffId: adminId, confirmedAt: new Date(), ...over });
  photoIds.push(id);
  return { id, storageKey };
}

async function makeInvite(placeId: string, over: Partial<typeof businessInvites.$inferInsert> = {}) {
  const [i] = await db
    .insert(businessInvites)
    .values({
      placeId,
      tokenHash: randomUUID().replace(/-/g, ""),
      tokenHint: "abcd",
      status: "approved",
      createdById: adminId,
      expiresAt: ago(40),
      respondedAt: ago(40),
      responderName: "Maria Santos",
      responderRole: "owner",
      responderContact: "maria@example.test",
      ...over,
    })
    .returning();
  return i;
}

const inviteRow = async (id: string) => (await db.select().from(businessInvites).where(eq(businessInvites.id, id)))[0];
const photoRow = async (id: string) => (await db.select().from(photos).where(eq(photos.id, id)))[0];

beforeAll(async () => {
  await db.insert(user).values({ id: adminId, name: "Admin", email: `${adminId}@example.test`, role: "admin", status: "active" });
  [{ id: destId }] = await db
    .insert(destinations)
    .values({ slug: `ret-${run}`, name: "Ret", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: 126.15, y: 9.78 } })
    .returning({ id: destinations.id });
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `ret-cat-${run}`, name: "Ret", plural: "Rets" }).returning({ id: categories.id });
});

afterAll(async () => {
  for (const key of keys) await deleteObject(key).catch(() => {});
  const subIds = placeIds.length ? (await db.select({ id: submissions.id }).from(submissions).where(inArray(submissions.placeId, placeIds))).map((r) => r.id) : [];
  const inviteIds = placeIds.length ? (await db.select({ id: businessInvites.id }).from(businessInvites).where(inArray(businessInvites.placeId, placeIds))).map((r) => r.id) : [];
  const entities = [...placeIds, ...photoIds, ...subIds, ...inviteIds];
  if (entities.length) await db.delete(auditLog).where(inArray(auditLog.entityId, entities));
  if (placeIds.length) await db.delete(places).where(inArray(places.id, placeIds)); // photos, invites, submissions cascade
  if (guestIds.length) await db.delete(guests).where(inArray(guests.id, guestIds));
  await db.delete(destinations).where(eq(destinations.id, destId));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(user).where(eq(user.id, adminId));
});

describe("retention", () => {
  it("removes requester name and email from removal requests closed more than the retention period ago", async () => {
    const place = await makePlace("approved", new Date());
    const requester = { name: "Pedro Reyes", email: "pedro@example.test", relationship: "owner" };
    const make = (status: "pending" | "approved", reviewedAt: Date | null) =>
      db
        .insert(submissions)
        .values({ kind: "report", origin: "community", placeId: place.id, status, reviewedAt, payload: { reason: "owner_unlist", note: "", requester } })
        .returning({ id: submissions.id })
        .then(([r]) => r.id);
    const old = await make("approved", ago(LEGAL.requesterDetailsMonths + 1));
    const recent = await make("approved", ago(LEGAL.requesterDetailsMonths - 6));
    const stillOpen = await make("pending", null);
    const payloadOf = async (id: string) => (await db.select().from(submissions).where(eq(submissions.id, id)))[0].payload as { reason: string; requester: Record<string, unknown> };

    const first = await runRetention(NOW);
    expect(first.requesterDetails).toBeGreaterThanOrEqual(1);
    expect(await payloadOf(old)).toMatchObject({ reason: "owner_unlist", requester: { name: null, email: null, relationship: "owner" } });
    expect((await payloadOf(recent)).requester).toMatchObject(requester);
    expect((await payloadOf(stillOpen)).requester).toMatchObject(requester);

    // Idempotent: nothing left to strip, the same rows are not touched again.
    const second = await runRetention(NOW);
    expect(second.requesterDetails).toBe(0);
  });

  it("removes who answered a preview link only once the place and photos haven't been shown for the consent period", async () => {
    const consentMonths = LEGAL.consentRecordYears * 12;
    const longAgo = ago(consentMonths + 6);
    const hiddenLongAgo = await makePlace("hidden", longAgo);
    const purge = await makeInvite(hiddenLongAgo.id, { respondedAt: longAgo, expiresAt: longAgo });
    const [sub] = await db
      .insert(submissions)
      .values({
        kind: "edit",
        origin: "business",
        placeId: hiddenLongAgo.id,
        payload: { changes: { name: "X" }, note: "From Maria Santos (owner) via the business preview. Please fix the name.", inviteId: purge.id },
      })
      .returning({ id: submissions.id });

    const stillListed = await makePlace("approved", longAgo);
    const keepListed = await makeInvite(stillListed.id, { respondedAt: longAgo, expiresAt: longAgo });

    const hiddenRecently = await makePlace("hidden", ago(6));
    const keepRecent = await makeInvite(hiddenRecently.id, { respondedAt: longAgo, expiresAt: longAgo });

    const answeredRecently = await makePlace("hidden", longAgo);
    const keepAnsweredRecently = await makeInvite(answeredRecently.id, { respondedAt: ago(6), expiresAt: ago(6) });

    const photoStillShown = await makePlace("hidden", longAgo);
    const keepPhoto = await makeInvite(photoStillShown.id, { respondedAt: longAgo, expiresAt: longAgo });
    const shown = await makePhoto(photoStillShown.id, { status: "approved", updatedAt: longAgo });
    await db.insert(photoPermissions).values({ photoId: shown.id, permission: "business_consent", inviteId: keepPhoto.id });

    const photoRejectedLongAgo = await makePlace("hidden", longAgo);
    const purgePhoto = await makeInvite(photoRejectedLongAgo.id, { status: "declined", respondedAt: longAgo, expiresAt: longAgo });
    const gone = await makePhoto(photoRejectedLongAgo.id, { status: "rejected", updatedAt: longAgo });
    await db.insert(photoPermissions).values({ photoId: gone.id, permission: "business_consent", inviteId: purgePhoto.id });

    const notClosed = await makePlace("hidden", longAgo);
    const keepOpen = await makeInvite(notClosed.id, { status: "opened", respondedAt: null, responderName: "Open Person", responderContact: "open@example.test", expiresAt: longAgo });

    await runRetention(NOW);

    expect(await inviteRow(purge.id)).toMatchObject({ responderName: null, responderContact: null, responderRole: "owner", status: "approved" });
    expect(await inviteRow(purgePhoto.id)).toMatchObject({ responderName: null, responderContact: null });
    const [edited] = await db.select().from(submissions).where(eq(submissions.id, sub.id));
    expect((edited.payload as { note: string }).note).toBe("From (name removed) (owner) via the business preview. Please fix the name.");
    for (const kept of [keepListed, keepRecent, keepAnsweredRecently, keepPhoto, keepOpen]) {
      expect(await inviteRow(kept.id), kept.id).toMatchObject({ responderName: expect.any(String), responderContact: expect.any(String) });
    }
    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, purge.id));
    expect(audits.map((a) => a.action)).toContain("business_invite.purge_responder");

    const again = await runRetention(NOW);
    expect(again.businessResponders).toBe(0);
  });

  it("deletes guests unused for the retention period, with their plans, and keeps active ones", async () => {
    const [stale, activeRecently, createdLongAgoButActive] = await db
      .insert(guests)
      .values([
        { createdAt: ago(20), lastSeenAt: ago(LEGAL.guestInactiveMonths + 1) },
        { createdAt: ago(20), lastSeenAt: ago(LEGAL.guestInactiveMonths - 2) },
        { createdAt: ago(30), lastSeenAt: new Date() },
      ])
      .returning({ id: guests.id });
    guestIds.push(stale.id, activeRecently.id, createdLongAgoButActive.id);
    const [plan] = await db.insert(plans).values({ guestId: stale.id, name: "Old trip", shareToken: randomUUID() }).returning({ id: plans.id });
    const [sub] = await db
      .insert(submissions)
      .values({ kind: "report", origin: "community", placeId: (await makePlace("approved", new Date())).id, guestId: stale.id, payload: { reason: "closed", note: "" } })
      .returning({ id: submissions.id });

    const result = await runRetention(NOW);
    expect(result.guests).toBeGreaterThanOrEqual(1);
    const left = (await db.select({ id: guests.id }).from(guests).where(inArray(guests.id, [stale.id, activeRecently.id, createdLongAgoButActive.id]))).map((g) => g.id);
    expect(left.sort()).toEqual([activeRecently.id, createdLongAgoButActive.id].sort());
    expect(await db.select().from(plans).where(eq(plans.id, plan.id))).toEqual([]);
    // What they sent stays, no longer linked to anyone.
    expect((await db.select().from(submissions).where(eq(submissions.id, sub.id)))[0].guestId).toBeNull();
    expect((await runRetention(NOW)).guests).toBe(0);
  });

  it("deletes the original of photos rejected long ago, once, and records it", async () => {
    const place = await makePlace("approved", new Date());
    const old = await makePhoto(place.id, { status: "rejected", updatedAt: ago(LEGAL.removedPhotoOriginalMonths + 1) });
    const recent = await makePhoto(place.id, { status: "rejected", updatedAt: ago(LEGAL.removedPhotoOriginalMonths - 6) });
    const approved = await makePhoto(place.id, { status: "approved", updatedAt: ago(40) });
    for (const p of [old, recent, approved]) await putObject(p.storageKey, Buffer.from("x"), "image/jpeg");

    const first = await runRetention(NOW);
    expect(first.rejectedOriginals).toBeGreaterThanOrEqual(1);
    expect(await headObject(old.storageKey)).toBeNull();
    expect(await headObject(recent.storageKey)).not.toBeNull();
    expect(await headObject(approved.storageKey)).not.toBeNull();
    const purged = await photoRow(old.id);
    expect(purged.originalPurgedAt).toBeInstanceOf(Date);
    expect(purged.updatedAt.getTime()).toBe(ago(LEGAL.removedPhotoOriginalMonths + 1).getTime()); // the rejection time is kept
    expect((await photoRow(recent.id)).originalPurgedAt).toBeNull();
    expect((await db.select().from(auditLog).where(eq(auditLog.entityId, old.id))).map((a) => a.action)).toContain("photo.original_purged");

    expect((await runRetention(NOW)).rejectedOriginals).toBe(0);
  });

  it("removes uploads that were requested but never confirmed after a day", async () => {
    const place = await makePlace("approved", new Date());
    const abandoned = await makePhoto(place.id, { confirmedAt: null, createdAt: hoursAgo(25) });
    const fresh = await makePhoto(place.id, { confirmedAt: null, createdAt: hoursAgo(1) });
    const confirmedOld = await makePhoto(place.id, { createdAt: hoursAgo(48) });
    for (const p of [abandoned, fresh, confirmedOld]) await putObject(p.storageKey, Buffer.from("x"), "image/jpeg");

    expect((await runRetention(NOW)).abandonedUploads).toBeGreaterThanOrEqual(1);
    expect(await photoRow(abandoned.id)).toBeUndefined();
    expect(await headObject(abandoned.storageKey)).toBeNull();
    expect(await photoRow(fresh.id)).toBeDefined();
    expect(await photoRow(confirmedOld.id)).toBeDefined();
    expect((await runRetention(NOW)).abandonedUploads).toBe(0);
  });
});
