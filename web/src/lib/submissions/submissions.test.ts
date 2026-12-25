import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { auditLog, categories, destinations, guests, photos, placeIdentifiers, places, submissions, user } from "@/db/schema";

const { revalidateTag } = vi.hoisted(() => ({ revalidateTag: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { db } from "@/db";
import { createPlace } from "../places";
import type { StaffActor } from "../permissions";
import {
  LIMITS,
  SubmissionForbiddenError,
  SubmissionRateLimitError,
  SubmissionStateError,
  SubmissionValidationError,
  approveSubmission,
  getSubmission,
  listQueue,
  mergeSubmission,
  queueCounts,
  rejectSubmission,
  submitEdit,
  submitNewPlace,
  submitReport,
} from ".";

const run = randomUUID().slice(0, 8);
const adminId = `sub-admin-${run}`;
const modId = `sub-mod-${run}`;
const HERE = { lat: 9.7869, lng: 126.1563 };

let destA: string;
let destB: string;
let categoryId: string;
const admin: StaffActor = { id: adminId, role: "admin", status: "active", scopedDestinationIds: [] };
let modB: StaffActor; // moderator scoped to destination B only
const guestIds: string[] = [];
const photoIds: string[] = [];

/** An approved photo row (no stored files: setPhotoStatus then has nothing to copy or delete). */
async function makePhoto(placeId: string, status: "approved" | "pending" = "approved") {
  const [p] = await db.insert(photos).values({ placeId, storageKey: `originals/${placeId}/${randomUUID()}`, status, rightsConfirmedAt: new Date() }).returning({ id: photos.id });
  photoIds.push(p.id);
  return p.id;
}
const placeIds: string[] = [];

async function newGuest() {
  const [g] = await db.insert(guests).values({}).returning({ id: guests.id });
  guestIds.push(g.id);
  return g.id;
}

async function makePlace(name: string, destinationId = destA, over: Record<string, unknown> = {}) {
  const p = await createPlace(
    { destinationId, categoryId, name, lat: HERE.lat, lng: HERE.lng, ...over },
    { type: "staff", staff: admin, approve: true },
  );
  placeIds.push(p.id);
  return p;
}

const suggestion = (over: Record<string, unknown> = {}) => ({
  name: "Tidal Cafe",
  destinationId: destA,
  categoryId,
  location: `${HERE.lat}, ${HERE.lng}`,
  why: "Quiet balcony over the water and great calamansi muffins.",
  ...over,
});

beforeAll(async () => {
  await db.insert(user).values([
    { id: adminId, name: "Admin", email: `${adminId}@example.test`, role: "admin", status: "active" },
    { id: modId, name: "Mod", email: `${modId}@example.test`, role: "moderator", status: "active" },
  ]);
  const [a, b] = await db
    .insert(destinations)
    .values([
      { slug: `sub-a-${run}`, name: "Sub A", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: HERE.lng, y: HERE.lat } },
      { slug: `sub-b-${run}`, name: "Sub B", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: 120, y: 15 } },
    ])
    .returning();
  destA = a.id;
  destB = b.id;
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `sub-cat-${run}`, name: "Sub", plural: "Subs" }).returning({ id: categories.id });
  modB = { id: modId, role: "moderator", status: "active", scopedDestinationIds: [destB] };
});

beforeEach(() => revalidateTag.mockClear());

afterAll(async () => {
  const subs = await db.select({ id: submissions.id }).from(submissions).where(inArray(submissions.guestId, guestIds));
  const fromReview = await db.select({ id: submissions.id }).from(submissions).where(inArray(submissions.placeId, placeIds));
  const subIds = [...new Set([...subs, ...fromReview].map((s) => s.id))];
  // Places created by approving a submission have no entry in placeIds: find them by creator and destination.
  const created = await db.select({ id: places.id }).from(places).where(inArray(places.destinationId, [destA, destB]));
  const allPlaces = [...new Set([...placeIds, ...created.map((p) => p.id)])];
  if (subIds.length) await db.delete(auditLog).where(inArray(auditLog.entityId, subIds));
  if (photoIds.length) await db.delete(auditLog).where(inArray(auditLog.entityId, photoIds));
  if (allPlaces.length) await db.delete(auditLog).where(inArray(auditLog.entityId, allPlaces));
  if (subIds.length) await db.delete(submissions).where(inArray(submissions.id, subIds));
  if (allPlaces.length) await db.delete(places).where(inArray(places.id, allPlaces));
  await db.delete(guests).where(inArray(guests.id, guestIds));
  await db.delete(destinations).where(inArray(destinations.id, [destA, destB]));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(user).where(inArray(user.id, [adminId, modId]));
});

describe("submitNewPlace", () => {
  it("stores a pending community submission with the parsed pin and likely duplicates", async () => {
    const existing = await makePlace("Tidal Cafe", destA, { address: "Main Rd" });
    const guest = await newGuest();
    const { id } = await submitNewPlace(
      suggestion({ location: `https://www.google.com/maps/place/Tidal+Cafe/@9.79,126.15,17z/data=!3d${HERE.lat}!4d${HERE.lng}`, links: "https://facebook.com/tidalcafe, @tidal.cafe" }),
      guest,
    );
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row).toMatchObject({ kind: "new_place", origin: "community", status: "pending", guestId: guest, placeId: null });
    expect(row.payload).toMatchObject({ name: "Tidal Cafe", destinationId: destA, lat: HERE.lat, lng: HERE.lng, links: ["https://facebook.com/tidalcafe", "@tidal.cafe"] });
    expect(row.matchCandidates.map((c) => c.placeId)).toContain(existing.id);
    expect(row.matchCandidates[0].score).toBeGreaterThan(0);

    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, id));
    expect(audit.map((a) => [a.action, a.actorType, a.actorId])).toEqual([["submission.create", "guest", guest]]);
  });

  it("explains what is wrong with the input and stores nothing", async () => {
    const guest = await newGuest();
    const bad = await submitNewPlace(suggestion({ name: "", why: "short", location: "somewhere nice" }), guest).catch((e) => e);
    expect(bad).toBeInstanceOf(SubmissionValidationError);
    expect(Object.keys(bad.fieldErrors).sort()).toEqual(["location", "name", "why"]);

    const short = await submitNewPlace(suggestion({ location: "https://maps.app.goo.gl/abc123" }), guest).catch((e) => e);
    expect(short.fieldErrors.location).toMatch(/shortened/);
    const abroad = await submitNewPlace(suggestion({ location: "35.68, 139.69" }), guest).catch((e) => e);
    expect(abroad.fieldErrors.location).toMatch(/Philippines/);
    const unknown = await submitNewPlace(suggestion({ destinationId: randomUUID() }), guest).catch((e) => e);
    expect(unknown.fieldErrors.destinationId).toBeDefined();

    expect(await db.select().from(submissions).where(eq(submissions.guestId, guest))).toHaveLength(0);
  });

  it("accepts a coordinate pair from the 'my location' button", async () => {
    const guest = await newGuest();
    const { id } = await submitNewPlace(suggestion({ location: { lat: HERE.lat, lng: HERE.lng } }), guest);
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row.payload).toMatchObject({ lat: HERE.lat, lng: HERE.lng });
  });

  it("limits each guest to 5 a day, and does not count invalid attempts", async () => {
    const guest = await newGuest();
    await submitNewPlace(suggestion({ name: "" }), guest).catch(() => undefined);
    for (let i = 0; i < LIMITS.perGuestPerDay; i++) await submitNewPlace(suggestion({ name: `Spot ${i}` }), guest);
    await expect(submitNewPlace(suggestion({ name: "One too many" }), guest)).rejects.toBeInstanceOf(SubmissionRateLimitError);
    // Another visitor is not affected.
    await expect(submitNewPlace(suggestion({ name: "Fine" }), await newGuest())).resolves.toBeDefined();
  });

  it("limits each address to 20 a day across guests", async () => {
    const ip = `203.0.113.${Math.floor(Math.random() * 200)}-${run}`;
    for (let i = 0; i < LIMITS.perIpPerDay; i++) await submitNewPlace(suggestion({ name: `Ip ${i}` }), await newGuest(), { ip });
    await expect(submitNewPlace(suggestion(), await newGuest(), { ip })).rejects.toBeInstanceOf(SubmissionRateLimitError);
    await expect(submitNewPlace(suggestion(), await newGuest(), { ip: `other-${run}` })).resolves.toBeDefined();
  });
});

describe("submitEdit and submitReport", () => {
  it("keeps only the fields that differ from the place", async () => {
    const place = await makePlace("Old Name", destA, { address: "Same St", hours: "9-5" });
    const guest = await newGuest();
    const { id } = await submitEdit(place.id, { name: "New Name", address: "Same St", hours: "8-6", location: { lat: HERE.lat, lng: HERE.lng } }, guest, { note: "signage" });
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row).toMatchObject({ kind: "edit", placeId: place.id, status: "pending" });
    expect(row.payload).toEqual({ changes: { name: "New Name", hours: "8-6" }, note: "signage" });

    await expect(submitEdit(place.id, { address: "Same St" }, guest)).rejects.toBeInstanceOf(SubmissionValidationError);
    await expect(submitEdit(place.id, { colour: "red" } as never, guest)).rejects.toBeInstanceOf(SubmissionValidationError);
  });

  it("only takes edits and reports for published places", async () => {
    const pending = await createPlace({ destinationId: destA, categoryId, name: "Not Yet", lat: HERE.lat, lng: HERE.lng }, { type: "guest" });
    placeIds.push(pending.id);
    const guest = await newGuest();
    await expect(submitEdit(pending.id, { name: "X" }, guest)).rejects.toBeInstanceOf(SubmissionValidationError);
    await expect(submitReport(pending.id, "closed", guest)).rejects.toBeInstanceOf(SubmissionValidationError);
    await expect(submitReport(randomUUID(), "closed", guest)).rejects.toBeInstanceOf(SubmissionValidationError);
  });

  it("stores a report once per guest, place and reason; 'other' needs a note", async () => {
    const place = await makePlace("Reported Place");
    const guest = await newGuest();
    const first = await submitReport(place.id, "closed", guest);
    const again = await submitReport(place.id, "closed", guest);
    expect(again.id).toBe(first.id);
    const other = await submitReport(place.id, "inappropriate", guest, { note: "rude" });
    expect(other.id).not.toBe(first.id);
    await expect(submitReport(place.id, "other", guest)).rejects.toBeInstanceOf(SubmissionValidationError);
    await expect(submitReport(place.id, "bogus" as never, guest)).rejects.toBeInstanceOf(SubmissionValidationError);
  });
});

describe("review queue", () => {
  it("lists pending items oldest first, scoped to the reviewer's destinations", async () => {
    const guest = await newGuest();
    const inA = await submitNewPlace(suggestion({ name: "Queue A" }), guest);
    const inB = await submitNewPlace(suggestion({ name: "Queue B", destinationId: destB, location: "14.6, 121" }), guest);
    const placeB = await makePlace("Place In B", destB);
    const editB = await submitEdit(placeB.id, { name: "Place In B2" }, guest);

    const all = await listQueue(admin, { status: "pending" });
    const mine = all.items.filter((i) => [inA.id, inB.id, editB.id].includes(i.id));
    expect(mine.map((i) => i.id)).toEqual([inA.id, inB.id, editB.id]); // oldest first
    expect(mine[1]).toMatchObject({ destinationId: destB, destinationName: "Sub B", kind: "new_place" });
    expect(mine[2].place).toMatchObject({ id: placeB.id, name: "Place In B" });

    const scoped = await listQueue(modB);
    const ids = scoped.items.map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining([inB.id, editB.id]));
    expect(ids).not.toContain(inA.id);
    expect(scoped.items.every((i) => i.destinationId === destB)).toBe(true);

    const onlyEdits = await listQueue(admin, { kind: "edit", destinationId: destB });
    expect(onlyEdits.items.map((i) => i.id)).toEqual([editB.id]);
    expect((await queueCounts(modB)).edit).toBe(1);

    await expect(listQueue({ ...modB, status: "disabled" })).rejects.toBeInstanceOf(SubmissionForbiddenError);
  });

  it("will not show a submission outside the reviewer's scope", async () => {
    const { id } = await submitNewPlace(suggestion({ name: "Out Of Scope" }), await newGuest());
    await expect(getSubmission(id, modB)).rejects.toBeInstanceOf(SubmissionForbiddenError);
    const detail = await getSubmission(id, admin);
    expect(detail.item.id).toBe(id);
  });
});

describe("approveSubmission", () => {
  it("creates a published place from a suggestion, with staff edits applied", async () => {
    const { id } = await submitNewPlace(suggestion({ name: "Approve Me", links: "https://www.instagram.com/approve.me/" }), await newGuest());
    const { placeId } = await approveSubmission(id, admin, { name: "Approved Cafe", tip: "Go at sunset" });
    const [place] = await db.select().from(places).where(eq(places.id, placeId!));
    expect(place).toMatchObject({ name: "Approved Cafe", status: "approved", tip: "Go at sunset", destinationId: destA, categoryId, isCommunityPick: true, createdById: adminId });
    expect(place.description).toContain("calamansi");
    expect(place.publishedAt).not.toBeNull();
    const identifiers = await db.select().from(placeIdentifiers).where(eq(placeIdentifiers.placeId, placeId!));
    expect(identifiers.map((i) => `${i.kind}=${i.valueNormalized}`)).toEqual(["instagram_handle=approve.me"]);

    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row).toMatchObject({ status: "approved", reviewedById: adminId, placeId });
    expect(row.reviewedAt).not.toBeNull();
    const audit = await db.select().from(auditLog).where(and(eq(auditLog.entityId, id), eq(auditLog.action, "submission.approve")));
    expect(audit).toHaveLength(1);
    expect(audit[0].actorId).toBe(adminId);
  });

  it("decides once: a second approval, rejection or merge is refused", async () => {
    const { id } = await submitNewPlace(suggestion({ name: "Once Only" }), await newGuest());
    await approveSubmission(id, admin);
    await expect(approveSubmission(id, admin)).rejects.toBeInstanceOf(SubmissionStateError);
    await expect(rejectSubmission(id, admin, "no")).rejects.toBeInstanceOf(SubmissionStateError);
    const count = await db.select().from(places).where(and(eq(places.destinationId, destA), eq(places.name, "Once Only")));
    expect(count).toHaveLength(1);
  });

  it("refuses a reviewer outside the destination and leaves everything untouched", async () => {
    const { id } = await submitNewPlace(suggestion({ name: "Not Yours" }), await newGuest());
    await expect(approveSubmission(id, modB)).rejects.toBeInstanceOf(SubmissionForbiddenError);
    await expect(rejectSubmission(id, modB, "nope")).rejects.toBeInstanceOf(SubmissionForbiddenError);
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row.status).toBe("pending");
    expect(await db.select().from(places).where(and(eq(places.destinationId, destA), eq(places.name, "Not Yours")))).toHaveLength(0);
  });

  it("refuses to publish into a destination the reviewer cannot manage, and rolls back", async () => {
    const { id } = await submitNewPlace(suggestion({ name: "Moved Out", destinationId: destB, location: "14.6, 121" }), await newGuest());
    await expect(approveSubmission(id, modB, { destinationId: destA })).rejects.toBeInstanceOf(SubmissionForbiddenError);
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row.status).toBe("pending");
  });

  it("applies an edit, or only the approved part of it", async () => {
    const place = await makePlace("Edit Target", destA, { hours: "9-5", address: "Old Rd" });
    const guest = await newGuest();
    const full = await submitEdit(place.id, { hours: "8-6", address: "New Rd" }, guest);
    await approveSubmission(full.id, admin);
    const [after] = await db.select().from(places).where(eq(places.id, place.id));
    expect(after).toMatchObject({ hours: "8-6", address: "New Rd" });

    const partial = await submitEdit(place.id, { hours: "7-9", address: "Third Rd" }, guest);
    await approveSubmission(partial.id, admin, { hours: "7-9" });
    const [later] = await db.select().from(places).where(eq(places.id, place.id));
    expect(later).toMatchObject({ hours: "7-9", address: "New Rd" });
    const [row] = await db.select().from(submissions).where(eq(submissions.id, partial.id));
    expect(row.status).toBe("approved");
  });

  it("marks a report handled, optionally hiding the place", async () => {
    const place = await makePlace("Report Target");
    const guest = await newGuest();
    const keep = await submitReport(place.id, "closed", guest);
    await approveSubmission(keep.id, admin);
    expect((await db.select().from(places).where(eq(places.id, place.id)))[0].status).toBe("approved");

    const hide = await submitReport(place.id, "inappropriate", guest, { note: "x" });
    await approveSubmission(hide.id, admin, { hidePlace: true });
    expect((await db.select().from(places).where(eq(places.id, place.id)))[0].status).toBe("hidden");
  });
});

describe("rejectSubmission", () => {
  it("needs a note and records it", async () => {
    const { id } = await submitNewPlace(suggestion({ name: "Reject Me" }), await newGuest());
    await expect(rejectSubmission(id, admin, "  ")).rejects.toBeInstanceOf(SubmissionValidationError);
    await rejectSubmission(id, admin, "Not a real place");
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row).toMatchObject({ status: "rejected", decisionNote: "Not a real place", reviewedById: adminId });
    expect((await listQueue(admin, { status: "pending" })).items.map((i) => i.id)).not.toContain(id);
  });
});

describe("mergeSubmission", () => {
  it("adds the suggestion's links and missing details to the existing place without creating another", async () => {
    const target = await makePlace("Merge Target", destA);
    const before = await db.select().from(places).where(eq(places.destinationId, destA));
    const { id } = await submitNewPlace(
      suggestion({ name: "Merge Target Cafe", area: "Poblacion", address: "Rizal St", links: "https://facebook.com/mergetarget" }),
      await newGuest(),
    );
    const detail = await getSubmission(id, admin);
    expect(detail.candidates.map((c) => c.place.id)).toContain(target.id);

    const result = await mergeSubmission(id, admin, target.id, "same place");
    expect(result).toEqual({ identifiersAdded: 1, filled: ["description", "area", "address"] });

    const [after] = await db.select().from(places).where(eq(places.id, target.id));
    expect(after).toMatchObject({ area: "Poblacion", address: "Rizal St" });
    const identifiers = await db.select().from(placeIdentifiers).where(eq(placeIdentifiers.placeId, target.id));
    expect(identifiers.map((i) => `${i.kind}=${i.valueNormalized}`)).toContain("facebook_url=facebook.com/mergetarget");
    expect(await db.select().from(places).where(eq(places.destinationId, destA))).toHaveLength(before.length);

    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row).toMatchObject({ status: "merged", placeId: target.id, decisionNote: "same place", reviewedById: adminId });
    await expect(mergeSubmission(id, admin, target.id)).rejects.toBeInstanceOf(SubmissionStateError);
  });

  it("does not take identifiers another place owns, and refuses edits, merged targets and out-of-scope targets", async () => {
    const owner = await makePlace("Owner", destA, { identifierFields: { facebook: "https://facebook.com/shared-page" } });
    const target = await makePlace("Other Target", destA);
    const { id } = await submitNewPlace(suggestion({ name: "Shared Page Cafe", links: "https://facebook.com/shared-page" }), await newGuest());
    const result = await mergeSubmission(id, admin, target.id);
    expect(result.identifiersAdded).toBe(0);
    expect(await db.select().from(placeIdentifiers).where(eq(placeIdentifiers.placeId, owner.id))).toHaveLength(1);

    const edit = await submitEdit(target.id, { hours: "1-2" }, await newGuest());
    await expect(mergeSubmission(edit.id, admin, owner.id)).rejects.toBeInstanceOf(SubmissionStateError);

    const another = await submitNewPlace(suggestion({ name: "Scope Check", destinationId: destB, location: "14.6, 121" }), await newGuest());
    await expect(mergeSubmission(another.id, modB, target.id)).rejects.toBeInstanceOf(SubmissionForbiddenError);
    const [row] = await db.select().from(submissions).where(eq(submissions.id, another.id));
    expect(row.status).toBe("pending");
  });
});

describe("removal requests", () => {
  const requester = { name: "Ana Cruz", email: "Ana@Example.test", relationship: "owner" as const };

  it("accepts the new reasons; owner and photo requests need a name, a valid email and a relationship", async () => {
    const place = await makePlace("Request Validation");
    const guest = await newGuest();
    await submitReport(place.id, "wrong_info", guest, { note: "hours changed" });
    for (const missing of ["name", "email", "relationship"] as const) {
      const err = await submitReport(place.id, "owner_unlist", guest, { ...requester, [missing]: undefined }).catch((e) => e);
      expect(err).toBeInstanceOf(SubmissionValidationError);
      expect(Object.keys(err.fieldErrors)).toContain(missing);
    }
    const bad = await submitReport(place.id, "owner_unlist", guest, { ...requester, email: "not-an-email" }).catch((e) => e);
    expect(bad.fieldErrors.email).toBeDefined();
    await expect(submitReport(place.id, "owner_unlist", guest, { ...requester, relationship: "cousin" as never })).rejects.toBeInstanceOf(SubmissionValidationError);
  });

  it("stores the requester only on removal requests, with a normalised email", async () => {
    const place = await makePlace("Request Payload");
    const guest = await newGuest();
    const { id } = await submitReport(place.id, "owner_unlist", guest, { ...requester, note: "please remove" });
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row.payload).toEqual({ reason: "owner_unlist", note: "please remove", requester: { name: "Ana Cruz", email: "ana@example.test", relationship: "owner" } });

    // Personal fields sent with an ordinary report are dropped.
    const plain = await submitReport(place.id, "closed", guest, { ...requester });
    const [plainRow] = await db.select().from(submissions).where(eq(submissions.id, plain.id));
    expect(plainRow.payload).toEqual({ reason: "closed", note: "" });
    // The audit entry never carries the requester.
    const [audit] = await db.select().from(auditLog).where(eq(auditLog.entityId, id));
    expect(JSON.stringify(audit.after)).not.toContain("example.test");
  });

  it("a photo request names one of the place's approved photos, or all of them", async () => {
    const place = await makePlace("Photo Request");
    const other = await makePlace("Other Photo Place");
    const mine = await makePhoto(place.id);
    const pending = await makePhoto(place.id, "pending");
    const elsewhere = await makePhoto(other.id);
    const guest = await newGuest();
    const ask = { ...requester, relationship: "photographer" as const };

    await expect(submitReport(place.id, "photo_removal", guest, ask)).rejects.toBeInstanceOf(SubmissionValidationError);
    for (const wrong of [elsewhere, pending, randomUUID()]) {
      await expect(submitReport(place.id, "photo_removal", guest, { ...ask, photos: [wrong] })).rejects.toBeInstanceOf(SubmissionValidationError);
    }
    const one = await submitReport(place.id, "photo_removal", guest, { ...ask, photos: [mine] });
    const same = await submitReport(place.id, "photo_removal", guest, { ...ask, photos: [mine] });
    expect(same.id).toBe(one.id);
    const all = await submitReport(place.id, "photo_removal", guest, { ...ask, photos: "all" });
    expect(all.id).not.toBe(one.id);
  });

  it("an owner's request hides the place when staff approve it", async () => {
    const place = await makePlace("Owner Unlist");
    const { id } = await submitReport(place.id, "owner_unlist", await newGuest(), requester);
    const queue = await listQueue(admin, { kind: "report" });
    expect(queue.items.find((i) => i.id === id)?.payload.reason).toBe("owner_unlist");
    await approveSubmission(id, admin, { hidePlace: true, note: "Confirmed by reply from the page" });
    expect((await db.select().from(places).where(eq(places.id, place.id)))[0].status).toBe("hidden");
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row.status).toBe("approved");
    expect(row.decisionNote).toBe("Confirmed by reply from the page");
  });

  it("a photo request rejects the chosen photos of that place only, and needs permission for the destination", async () => {
    const place = await makePlace("Photo Takedown");
    const keep = await makePhoto(place.id);
    const remove = await makePhoto(place.id);
    const other = await makePlace("Not This Place");
    const foreign = await makePhoto(other.id);
    const { id } = await submitReport(place.id, "photo_removal", await newGuest(), { ...requester, relationship: "photographer", photos: [remove] });

    const detail = await getSubmission(id, admin);
    expect(detail.photos.find((p) => p.id === remove)?.requested).toBe(true);
    expect(detail.photos.find((p) => p.id === keep)?.requested).toBe(false);

    await expect(approveSubmission(id, admin, { removePhotoIds: [foreign] })).rejects.toBeInstanceOf(SubmissionValidationError);
    await expect(approveSubmission(id, modB, { removePhotoIds: [remove] })).rejects.toBeInstanceOf(SubmissionForbiddenError);
    expect((await db.select().from(photos).where(eq(photos.id, remove)))[0].status).toBe("approved");

    await approveSubmission(id, admin, { removePhotoIds: [remove] });
    const statuses = Object.fromEntries((await db.select().from(photos).where(inArray(photos.id, [keep, remove, foreign]))).map((p) => [p.id, p.status]));
    expect(statuses).toEqual({ [keep]: "approved", [remove]: "rejected", [foreign]: "approved" });
    expect((await db.select().from(places).where(eq(places.id, place.id)))[0].status).toBe("approved");
  });
});
