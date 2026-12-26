import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
// No real storage or queue: the upload URL and the jobs are outside this test.
vi.mock("@/lib/storage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/storage")>();
  return { ...real, createUploadUrl: vi.fn(async () => ({ url: "http://storage.test/upload", headers: {} })) };
});
vi.mock("@/lib/jobs", () => ({ enqueuePhotoProcessing: vi.fn(async () => {}), enqueueSeoRefresh: vi.fn(async () => {}) }));

import { db } from "@/db";
import { auditLog, categories, destinations, guests, photoPermissions, photos, places, user } from "@/db/schema";
import { enqueueSeoRefresh } from "@/lib/jobs";
import type { StaffActor } from "@/lib/permissions";
import { isSeoPermittedPhoto } from "@/lib/seo/photo-rights";
import { updatePhotoDetails } from "./admin";
import { PhotoIntakeError, requestGuestPhotoUpload, requestStaffPhotoUpload, type PhotoUploadRequest } from "./intake";
import { parseUploadInput } from "./result";
import { effectiveSource, type PhotoSource } from "./source";

/**
 * "Where's this from?" on the server: staff uploads store the source, fill an empty credit from it, need the checklist
 * tick for social and website photos, and validate the link to the post; editing the source later is audited, checked
 * the same way and queues the SEO refresh. The SEO photo rule follows the source.
 */
const run = randomUUID().slice(0, 8);
const staffId = `src-staff-${run}`;
const ids = { dest: "", cat: "", place: "", guest: "" };
const staff: StaffActor = { id: staffId, role: "admin", status: "active", scopedDestinationIds: [] };
const PLACE = "Tasa Test Cafe";

const req = (over: Partial<PhotoUploadRequest> = {}): PhotoUploadRequest => ({ placeId: ids.place, contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true, ...over });
const rowOf = async (id: string) => (await db.select().from(photos).where(eq(photos.id, id)))[0];
const rights = async (id: string) => {
  const p = await rowOf(id);
  const [perm] = await db.select().from(photoPermissions).where(eq(photoPermissions.photoId, id));
  return isSeoPermittedPhoto({ permission: perm?.permission ?? null, source: p.source, submittedByStaff: Boolean(p.submittedByStaffId), sourceUrl: p.sourceUrl, credit: p.credit });
};

beforeAll(async () => {
  await db.insert(user).values({ id: staffId, name: "Source Staff", email: `${staffId}@example.test`, role: "admin", status: "active" });
  const [d] = await db.insert(destinations).values({ slug: `src-${run}`, name: "Src", kind: "city", province: "T", islandGroup: "Luzon", center: { x: 121, y: 14 } }).returning();
  const [c] = await db.insert(categories).values({ slug: `src-cat-${run}`, name: "Src", plural: "Srcs" }).returning();
  const [p] = await db.insert(places).values({ slug: `src-place-${run}`, destinationId: d.id, categoryId: c.id, name: PLACE, nameNormalized: "tasa test cafe", location: { x: 121, y: 14 } }).returning();
  const [g] = await db.insert(guests).values({}).returning();
  Object.assign(ids, { dest: d.id, cat: c.id, place: p.id, guest: g.id });
});

beforeEach(() => vi.mocked(enqueueSeoRefresh).mockClear());

afterAll(async () => {
  const photoIds = (await db.select({ id: photos.id }).from(photos).where(eq(photos.placeId, ids.place))).map((r) => r.id);
  if (photoIds.length) await db.delete(auditLog).where(inArray(auditLog.entityId, photoIds));
  await db.delete(places).where(eq(places.id, ids.place)); // photos cascade
  await db.delete(categories).where(eq(categories.id, ids.cat));
  await db.delete(destinations).where(eq(destinations.id, ids.dest));
  await db.delete(guests).where(eq(guests.id, ids.guest));
  await db.delete(user).where(eq(user.id, staffId));
});

describe("staff upload with a source", () => {
  it("a batch choice applies to every photo, a per-photo override wins, and empty credits follow each photo's source", async () => {
    const batch: PhotoSource = "instagram";
    const overrides: (PhotoSource | null)[] = [null, "own_photo", null];
    const sent = [];
    for (const override of overrides) {
      const source = effectiveSource(batch, override);
      sent.push(await requestStaffPhotoUpload(req({ source: source ?? undefined, checklistConfirmed: true, sourceUrl: "https://www.instagram.com/p/abc/" }), staff));
    }
    const rows = await Promise.all(sent.map((s) => rowOf(s.photoId)));
    expect(rows.map((r) => [r.source, r.credit, r.sourceUrl])).toEqual([
      ["instagram", `${PLACE} on Instagram`, "https://www.instagram.com/p/abc/"],
      ["own_photo", "wtggrlg", "https://www.instagram.com/p/abc/"],
      ["instagram", `${PLACE} on Instagram`, "https://www.instagram.com/p/abc/"],
    ]);
    // A credit staff typed for the batch is kept as is.
    const typed = await requestStaffPhotoUpload(req({ source: "website", credit: "Photo by Juan", checklistConfirmed: true }), staff);
    expect(await rowOf(typed.photoId)).toMatchObject({ source: "website", credit: "Photo by Juan" });
    // The source and the tick are in the audit trail.
    const [audit] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, sent[0].photoId), eq(auditLog.action, "photo.upload_requested")));
    expect(audit.after).toMatchObject({ source: "instagram", checklistConfirmed: true });
  });

  it("auto-credit for every source", async () => {
    const expected: Record<PhotoSource, string> = {
      facebook: `${PLACE} on Facebook`,
      instagram: `${PLACE} on Instagram`,
      threads: `${PLACE} on Threads`,
      website: `${PLACE} website`,
      own_photo: "wtggrlg",
      owner_sent: PLACE,
    };
    for (const [source, credit] of Object.entries(expected) as [PhotoSource, string][]) {
      const r = await requestStaffPhotoUpload(req({ source, checklistConfirmed: true }), staff);
      expect((await rowOf(r.photoId)).credit, source).toBe(credit);
    }
  });

  it("refuses social and website photos without the checklist tick, and writes nothing", async () => {
    const before = (await db.select({ id: photos.id }).from(photos).where(eq(photos.placeId, ids.place))).length;
    for (const source of ["facebook", "instagram", "threads", "website"] as const) {
      await expect(requestStaffPhotoUpload(req({ source }), staff), source).rejects.toMatchObject({ code: "checklist_required" });
      await expect(requestStaffPhotoUpload(req({ source, checklistConfirmed: "yes" as unknown as boolean }), staff), source).rejects.toBeInstanceOf(PhotoIntakeError);
    }
    expect((await db.select({ id: photos.id }).from(photos).where(eq(photos.placeId, ids.place))).length).toBe(before);
    // "We took it" and "Owner sent it" don't need it.
    await expect(requestStaffPhotoUpload(req({ source: "own_photo" }), staff)).resolves.toMatchObject({ photoId: expect.any(String) });
    await expect(requestStaffPhotoUpload(req({ source: "owner_sent" }), staff)).resolves.toMatchObject({ photoId: expect.any(String) });
  });

  it("validates the link to the post and the source value", async () => {
    await expect(requestStaffPhotoUpload(req({ source: "own_photo", sourceUrl: "javascript:alert(1)" }), staff)).rejects.toMatchObject({ code: "invalid" });
    await expect(requestStaffPhotoUpload(req({ source: "tiktok" as PhotoSource }), staff)).rejects.toMatchObject({ code: "invalid" });
  });

  it("guests can never set a source, a link or skip into staff rules", async () => {
    const r = await requestGuestPhotoUpload(req({ source: "own_photo", checklistConfirmed: true }), ids.guest);
    expect(await rowOf(r.photoId)).toMatchObject({ source: null, credit: "", sourceUrl: null });
    // The server actions' input parser drops them for guests and keeps them for staff.
    const raw = { placeId: ids.place, contentType: "image/jpeg", sizeBytes: 10, rightsConfirmed: true, source: "instagram", sourceUrl: " https://x.test/p ", checklistConfirmed: true };
    expect(parseUploadInput(raw, { allowCredit: false })).not.toHaveProperty("source");
    expect(parseUploadInput(raw, { allowCredit: false })).not.toHaveProperty("checklistConfirmed");
    expect(parseUploadInput(raw, { allowCredit: true })).toMatchObject({ source: "instagram", sourceUrl: "https://x.test/p", checklistConfirmed: true });
    expect(parseUploadInput({ ...raw, source: "tiktok" }, { allowCredit: true })).toBeNull();
  });

  it("the SEO photo rule follows the source", async () => {
    const own = await requestStaffPhotoUpload(req({ source: "own_photo" }), staff);
    const insta = await requestStaffPhotoUpload(req({ source: "instagram", checklistConfirmed: true }), staff);
    const sent = await requestStaffPhotoUpload(req({ source: "owner_sent" }), staff);
    expect([await rights(own.photoId), await rights(insta.photoId), await rights(sent.photoId)]).toEqual([true, false, true]);
  });
});

describe("editing the source later", () => {
  it("needs the tick to switch to a social source, moves the automatic credit along, audits it and queues the SEO refresh", async () => {
    const { photoId } = await requestStaffPhotoUpload(req({ source: "own_photo" }), staff);
    expect(await rowOf(photoId)).toMatchObject({ source: "own_photo", credit: "wtggrlg" });
    const details = { caption: "", credit: "wtggrlg", sourceUrl: "" };

    await expect(updatePhotoDetails(photoId, { ...details, source: "instagram" }, staff)).rejects.toMatchObject({ code: "checklist_required" });
    expect((await rowOf(photoId)).source).toBe("own_photo");
    expect(enqueueSeoRefresh).not.toHaveBeenCalled();

    await updatePhotoDetails(photoId, { ...details, source: "instagram", sourceUrl: "https://www.instagram.com/p/xyz/", checklistConfirmed: true }, staff);
    expect(await rowOf(photoId)).toMatchObject({ source: "instagram", credit: `${PLACE} on Instagram`, sourceUrl: "https://www.instagram.com/p/xyz/" });
    expect(await rights(photoId)).toBe(false);
    expect(enqueueSeoRefresh).toHaveBeenCalledWith({ placeIds: [ids.place] });
    const [audit] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, photoId), eq(auditLog.action, "photo.update_source")));
    expect(audit).toMatchObject({ before: { source: "own_photo" }, after: { source: "instagram", checklistConfirmed: true } });

    // Back to "Owner sent it": no tick needed, the credit follows, and the photo may be used for search again.
    await updatePhotoDetails(photoId, { caption: "", credit: `${PLACE} on Instagram`, sourceUrl: "", source: "owner_sent" }, staff);
    expect(await rowOf(photoId)).toMatchObject({ source: "owner_sent", credit: PLACE });
    expect(await rights(photoId)).toBe(true);

    // A credit staff wrote themselves is kept; leaving the source out keeps it unchanged.
    await updatePhotoDetails(photoId, { caption: "Counter", credit: "Juan", sourceUrl: "" }, staff);
    expect(await rowOf(photoId)).toMatchObject({ source: "owner_sent", credit: "Juan", caption: "Counter" });
    const sourceAudits = await db.select().from(auditLog).where(and(eq(auditLog.entityId, photoId), eq(auditLog.action, "photo.update_source")));
    expect(sourceAudits).toHaveLength(2);
  });
});
