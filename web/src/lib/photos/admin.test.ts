import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, categories, destinations, guests, photos, places } from "@/db/schema";
import type { StaffActor } from "@/lib/permissions";
import { listReview, reviewCount } from "@/lib/review";
import { destinationIdOfPhoto, listPendingPhotos, listPlacePhotos, reprocessPhoto, updatePhotoDetails } from "./admin";

const tag = `a${Date.now()}`;
const ids = { dest: "", otherDest: "", cat: "", place: "", otherPlace: "", guest: "" };
const photoIds: string[] = [];
const staff = (over: Partial<StaffActor> = {}): StaffActor => ({ id: "s", role: "admin", status: "active", scopedDestinationIds: [], ...over });

async function addPhoto(placeId: string, over: Partial<typeof photos.$inferInsert> = {}) {
  const [p] = await db
    .insert(photos)
    .values({ placeId, storageKey: `originals/${placeId}/${crypto.randomUUID()}`, rightsConfirmedAt: new Date(), submittedByGuestId: ids.guest, confirmedAt: new Date(), ...over })
    .returning();
  photoIds.push(p.id);
  return p;
}

beforeAll(async () => {
  vi.stubEnv("JOBS_DISABLED", "1");
  const mkDest = async (n: string) =>
    (await db.insert(destinations).values({ slug: `d-${n}-${tag}`, name: n, kind: "city", province: "T", islandGroup: "Luzon", center: { x: 121, y: 14 } }).returning())[0];
  const [d1, d2] = [await mkDest("one"), await mkDest("two")];
  const [c] = await db.insert(categories).values({ slug: `c-${tag}`, name: "C", plural: "Cs" }).returning();
  const mkPlace = async (slug: string, destinationId: string) =>
    (await db.insert(places).values({ slug: `${slug}-${tag}`, destinationId, categoryId: c.id, name: slug, nameNormalized: slug, location: { x: 121, y: 14 } }).returning())[0];
  const [p1, p2] = [await mkPlace("p1", d1.id), await mkPlace("p2", d2.id)];
  const [g] = await db.insert(guests).values({}).returning();
  Object.assign(ids, { dest: d1.id, otherDest: d2.id, cat: c.id, place: p1.id, otherPlace: p2.id, guest: g.id });
});

afterAll(async () => {
  if (photoIds.length) await db.delete(auditLog).where(inArray(auditLog.entityId, photoIds));
  await db.delete(places).where(inArray(places.id, [ids.place, ids.otherPlace]));
  await db.delete(destinations).where(inArray(destinations.id, [ids.dest, ids.otherDest]));
  await db.delete(categories).where(eq(categories.id, ids.cat));
  await db.delete(guests).where(eq(guests.id, ids.guest));
});

describe("listPendingPhotos", () => {
  it("lists pending photos oldest first, scoped to the moderator's destinations", async () => {
    const older = await addPhoto(ids.place, { createdAt: new Date("2020-01-01") });
    const newer = await addPhoto(ids.place, { createdAt: new Date("2020-02-01") });
    const elsewhere = await addPhoto(ids.otherPlace, { createdAt: new Date("2020-03-01") });
    const approved = await addPhoto(ids.place, { status: "approved" });

    const all = (await listPendingPhotos(staff(), 500)).map((r) => r.id);
    expect(all).toEqual(expect.arrayContaining([older.id, newer.id, elsewhere.id]));
    expect(all).not.toContain(approved.id);
    expect(all.indexOf(older.id)).toBeLessThan(all.indexOf(newer.id));

    const scoped = (await listPendingPhotos(staff({ role: "moderator", scopedDestinationIds: [ids.dest] }), 500)).map((r) => r.id);
    expect(scoped).toContain(older.id);
    expect(scoped).not.toContain(elsewhere.id);
  });

  it("leaves out uploads that were requested but never confirmed, in the photo queue and in Review", async () => {
    const abandoned = await addPhoto(ids.place, { confirmedAt: null });
    const confirmed = await addPhoto(ids.place);
    const admin = staff();
    expect((await listPendingPhotos(admin, 500)).map((r) => r.id)).toEqual(expect.arrayContaining([confirmed.id]));
    expect((await listPendingPhotos(admin, 500)).map((r) => r.id)).not.toContain(abandoned.id);
    const review = (await listReview(admin, { destinationId: ids.dest })).map((r) => r.key);
    expect(review).toContain(`photo:${confirmed.id}`);
    expect(review).not.toContain(`photo:${abandoned.id}`);
    const before = await reviewCount(admin);
    await db.update(photos).set({ confirmedAt: new Date() }).where(eq(photos.id, abandoned.id));
    expect(await reviewCount(admin)).toBe(before + 1);
  });

  it("shows nothing to people who cannot moderate", async () => {
    expect(await listPendingPhotos(staff({ status: "disabled" }))).toEqual([]);
  });
});

describe("listPlacePhotos", () => {
  it("returns every status with submitter and processed state", async () => {
    const pending = await addPhoto(ids.place);
    const processed = await addPhoto(ids.place, { status: "approved", processedAt: new Date(), variants: [{ width: 480, height: 320, key: "public/x/y/480.webp" }] });
    const rows = await listPlacePhotos(ids.place);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId[pending.id]).toMatchObject({ status: "pending", processed: false, submitter: { kind: "guest" } });
    expect(byId[processed.id]).toMatchObject({ status: "approved", processed: true });
    expect(rows.every((r) => r.placeId === ids.place)).toBe(true);
  });
});

describe("updatePhotoDetails", () => {
  it("edits caption, credit and source, and audits it", async () => {
    const p = await addPhoto(ids.place);
    await updatePhotoDetails(p.id, { caption: " Sunset ", credit: "Ana", sourceUrl: "https://example.com/a" }, staff());
    const [row] = await db.select().from(photos).where(eq(photos.id, p.id));
    expect(row).toMatchObject({ caption: "Sunset", credit: "Ana", sourceUrl: "https://example.com/a" });
    await updatePhotoDetails(p.id, { caption: "", credit: "", sourceUrl: "" }, staff());
    expect((await db.select().from(photos).where(eq(photos.id, p.id)))[0].sourceUrl).toBeNull();
    expect((await db.select().from(auditLog).where(eq(auditLog.entityId, p.id))).map((a) => a.action)).toContain("photo.update_details");
  });

  it("refuses bad links and staff outside the destination", async () => {
    const p = await addPhoto(ids.place);
    await expect(updatePhotoDetails(p.id, { caption: "", credit: "", sourceUrl: "javascript:alert(1)" }, staff())).rejects.toMatchObject({ code: "invalid" });
    const outsider = staff({ role: "moderator", scopedDestinationIds: [ids.otherDest] });
    await expect(updatePhotoDetails(p.id, { caption: "x", credit: "", sourceUrl: "" }, outsider)).rejects.toMatchObject({ code: "forbidden" });
    expect((await db.select().from(photos).where(eq(photos.id, p.id)))[0].caption).toBe("");
  });
});

describe("reprocessPhoto and destinationIdOfPhoto", () => {
  it("needs photo.approve for the destination, and not for rejected photos", async () => {
    const p = await addPhoto(ids.place);
    const outsider = staff({ role: "moderator", scopedDestinationIds: [ids.otherDest] });
    await expect(reprocessPhoto(p.id, outsider)).rejects.toMatchObject({ code: "forbidden" });
    await expect(reprocessPhoto(p.id, staff())).resolves.toBeUndefined(); // jobs disabled: audited, nothing queued
    const rejected = await addPhoto(ids.place, { status: "rejected" });
    await expect(reprocessPhoto(rejected.id, staff())).rejects.toMatchObject({ code: "invalid" });
    await expect(reprocessPhoto(crypto.randomUUID(), staff())).rejects.toMatchObject({ code: "photo_not_found" });
  });

  it("finds a photo's destination, or null for junk ids", async () => {
    const p = await addPhoto(ids.otherPlace);
    expect(await destinationIdOfPhoto(p.id)).toBe(ids.otherDest);
    expect(await destinationIdOfPhoto("nope")).toBeNull();
    expect(await destinationIdOfPhoto(crypto.randomUUID())).toBeNull();
  });
});
