import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { auditLog, categories, destinations, guests, photos, places, sourceImports, submissions, user } from "@/db/schema";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { db } from "@/db";
import { createPlace } from "../places";
import { createImport } from "../imports";
import type { StaffActor } from "../permissions";
import { submitNewPlace, submitReport } from "../submissions";
import { listReview, reviewCount } from ".";

const run = randomUUID().slice(0, 8);
const adminId = `rv-admin-${run}`;
const modId = `rv-mod-${run}`;
const HERE = { lat: 9.7869, lng: 126.1563 };

let destA: string;
let destB: string;
let categoryId: string;
let guestId: string;
const admin: StaffActor = { id: adminId, role: "admin", status: "active", scopedDestinationIds: [] };
let modB: StaffActor;
let invited: StaffActor;
const placeIds: string[] = [];

beforeAll(async () => {
  await db.insert(user).values([
    { id: adminId, name: "Admin", email: `${adminId}@example.test`, role: "admin", status: "active" },
    { id: modId, name: "Mod", email: `${modId}@example.test`, role: "moderator", status: "active" },
  ]);
  const [a, b] = await db
    .insert(destinations)
    .values([
      { slug: `rv-a-${run}`, name: "Rv A", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: HERE.lng, y: HERE.lat } },
      { slug: `rv-b-${run}`, name: "Rv B", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: 120, y: 15 } },
    ])
    .returning();
  destA = a.id;
  destB = b.id;
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `rv-cat-${run}`, name: "Rv", plural: "Rvs" }).returning({ id: categories.id });
  [{ id: guestId }] = await db.insert(guests).values({}).returning({ id: guests.id });
  modB = { id: modId, role: "moderator", status: "active", scopedDestinationIds: [destB] };
  invited = { id: modId, role: "moderator", status: "invited", scopedDestinationIds: [] };
});

afterAll(async () => {
  const placesHere = await db.select({ id: places.id }).from(places).where(inArray(places.destinationId, [destA, destB]));
  const allPlaces = [...new Set([...placeIds, ...placesHere.map((p) => p.id)])];
  const subs = await db.select({ id: submissions.id }).from(submissions).where(inArray(submissions.guestId, [guestId]));
  const staffSubs = await db.select({ id: submissions.id }).from(submissions).where(eq(submissions.staffId, adminId));
  const imports = await db.select({ id: sourceImports.id }).from(sourceImports).where(eq(sourceImports.createdById, adminId));
  const ids = [...subs, ...staffSubs, ...imports].map((r) => r.id);
  if (ids.length) await db.delete(auditLog).where(inArray(auditLog.entityId, ids));
  if (allPlaces.length) await db.delete(auditLog).where(inArray(auditLog.entityId, allPlaces));
  await db.delete(submissions).where(inArray(submissions.id, ids));
  if (imports.length) await db.delete(sourceImports).where(inArray(sourceImports.id, imports.map((i) => i.id)));
  if (allPlaces.length) await db.delete(places).where(inArray(places.id, allPlaces)); // photos cascade
  await db.delete(guests).where(eq(guests.id, guestId));
  await db.delete(destinations).where(inArray(destinations.id, [destA, destB]));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(user).where(inArray(user.id, [adminId, modId]));
});

describe("review aggregation", () => {
  it("lists every kind of waiting item, oldest first, with the right label, destination and link", async () => {
    const before = await reviewCount(admin);
    const approved = await createPlace({ destinationId: destA, categoryId, name: "Approved Spot", lat: HERE.lat, lng: HERE.lng }, { type: "staff", staff: admin, approve: true });
    const draft = await createPlace({ destinationId: destA, categoryId, name: "Draft Spot", lat: 9.9, lng: 126.3 }, { type: "staff", staff: admin });
    placeIds.push(approved.id, draft.id);

    const { id: newPlaceId } = await submitNewPlace(
      { name: "Visitor Idea", destinationId: destA, categoryId, location: "9.7, 126.2", why: "A quiet spot with a view of the water and cheap fish.", links: "" },
      guestId,
    );
    const { id: reportId } = await submitReport(approved.id, "closed", guestId);
    const imported = await createImport(admin, {
      url: `https://www.facebook.com/groups/${run}/posts/1`,
      places: [{ name: "Imported Spot", destinationId: destA, categoryId, pin: "9.75, 126.25", description: "From a post." }],
    });
    const [photo] = await db
      .insert(photos)
      .values({ placeId: approved.id, storageKey: `test/${run}.jpg`, rightsConfirmedAt: new Date(), confirmedAt: new Date(), status: "pending" })
      .returning({ id: photos.id });

    const items = await listReview(admin, { destinationId: destA });
    const byKey = new Map(items.map((i) => [i.key, i]));

    expect(byKey.get(`submission:${newPlaceId}`)).toMatchObject({ type: "new_place", label: "New place", placeName: "Visitor Idea", destinationName: "Rv A", href: `/admin/queue/${newPlaceId}` });
    expect(byKey.get(`submission:${reportId}`)).toMatchObject({ type: "report", label: "Report", placeName: "Approved Spot", href: `/admin/queue/${reportId}` });
    expect(byKey.get(`submission:${imported.submissionIds[0]}`)).toMatchObject({ type: "import", label: "Import from Facebook", placeName: "Imported Spot" });
    expect(byKey.get(`photo:${photo.id}`)).toMatchObject({ type: "photo", label: "Photo", placeName: "Approved Spot", href: `/admin/places/${approved.id}/photos` });
    expect(byKey.get(`draft:${draft.id}`)).toMatchObject({ type: "draft", label: "Staff draft", placeName: "Draft Spot", href: `/admin/places/${draft.id}` });
    expect(items).toHaveLength(5);
    expect(byKey.has(`draft:${approved.id}`)).toBe(false);

    const times = items.map((i) => i.createdAt.getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(await reviewCount(admin)).toBe(before + 5);
  });

  it("filters by destination", async () => {
    expect(await listReview(admin, { destinationId: destB })).toEqual([]);
  });

  it("only shows a scoped moderator their own destinations, in the list and in the count", async () => {
    expect(await listReview(modB)).toEqual([]);
    expect(await reviewCount(modB)).toBe(0);
    expect(await listReview(modB, { destinationId: destA })).toEqual([]);
  });

  it("shows nothing to staff who may not act", async () => {
    expect(await listReview(invited)).toEqual([]);
    expect(await reviewCount(invited)).toBe(0);
  });
});

describe("removal requests in review", () => {
  it("get their own chip and come before older items", async () => {
    const place = await createPlace({ destinationId: destB, categoryId, name: "Takedown Spot", lat: 15, lng: 120 }, { type: "staff", staff: admin, approve: true });
    placeIds.push(place.id);
    const { id: older } = await submitReport(place.id, "closed", guestId);
    const requester = { name: "Owner", email: "owner@example.test", relationship: "owner" as const };
    const { id: unlist } = await submitReport(place.id, "owner_unlist", guestId, requester);
    const [photo] = await db.insert(photos).values({ placeId: place.id, storageKey: `test/${run}-t.jpg`, rightsConfirmedAt: new Date(), status: "approved" }).returning({ id: photos.id });
    const { id: photoReq } = await submitReport(place.id, "photo_removal", guestId, { ...requester, relationship: "photographer", photos: [photo.id] });

    const items = await listReview(admin, { destinationId: destB });
    expect(items.map((i) => i.key)).toEqual([`submission:${unlist}`, `submission:${photoReq}`, `submission:${older}`]);
    expect(items[0]).toMatchObject({ type: "takedown", label: "Owner wants it unlisted" });
    expect(items[1]).toMatchObject({ type: "takedown", label: "Photo removal request" });
    expect(items[2]).toMatchObject({ type: "report", label: "Report" });
  });
});
