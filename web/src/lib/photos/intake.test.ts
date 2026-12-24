import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, categories, destinations, guests, photos, places } from "@/db/schema";
import { photoSrc } from "@/lib/photos/url";
import { deleteObject, getObject, headObject } from "@/lib/storage";
import { enqueuePhotoProcessing, startWorkers, stopJobs } from "@/lib/jobs";
import {
  PhotoIntakeError,
  confirmPhotoUploaded,
  processPhoto,
  requestPhotoUpload,
  setCoverPhoto,
  setPhotoStatus,
} from "./intake";

const tag = `t${Date.now()}`;
const ids = { destination: "", category: "", place: "", guest: "" };
const photoIds: string[] = [];

async function jpegWithGps() {
  return sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#e67e22" } })
    .withMetadata({ exif: { IFD3: { GPSLatitudeRef: "N", GPSLatitude: "14/1 35/1 0/1" } } })
    .jpeg()
    .toBuffer();
}

async function upload(bytes: Buffer, contentType = "image/jpeg") {
  const req = await requestPhotoUpload({
    placeId: ids.place,
    contentType,
    sizeBytes: bytes.length,
    rightsConfirmed: true,
    credit: "Test",
    submittedBy: { guestId: ids.guest },
  });
  photoIds.push(req.photoId);
  const res = await fetch(req.uploadUrl, { method: "PUT", headers: req.headers, body: new Uint8Array(bytes) });
  expect(res.ok).toBe(true);
  return req;
}

beforeAll(async () => {
  vi.stubEnv("JOBS_DISABLED", "1");
  const [d] = await db
    .insert(destinations)
    .values({ slug: `d-${tag}`, name: "Test", kind: "city", province: "Test", islandGroup: "Luzon", center: { x: 121, y: 14 } })
    .returning();
  const [c] = await db.insert(categories).values({ slug: `c-${tag}`, name: "Cat", plural: "Cats" }).returning();
  const [p] = await db
    .insert(places)
    .values({
      slug: `p-${tag}`,
      destinationId: d.id,
      categoryId: c.id,
      name: "Test place",
      nameNormalized: "test place",
      location: { x: 121, y: 14 },
    })
    .returning();
  const [g] = await db.insert(guests).values({}).returning();
  Object.assign(ids, { destination: d.id, category: c.id, place: p.id, guest: g.id });
});

afterAll(async () => {
  await stopJobs();
  const rows = photoIds.length ? await db.select().from(photos).where(inArray(photos.id, photoIds)) : [];
  for (const r of rows) {
    await deleteObject(r.storageKey).catch(() => {});
    for (const v of r.variants) await deleteObject(v.key).catch(() => {});
  }
  if (photoIds.length) await db.delete(auditLog).where(inArray(auditLog.entityId, photoIds));
  if (ids.place) await db.delete(places).where(eq(places.id, ids.place)); // cascades photos
  if (ids.category) await db.delete(categories).where(eq(categories.id, ids.category));
  if (ids.destination) await db.delete(destinations).where(eq(destinations.id, ids.destination));
  if (ids.guest) await db.delete(guests).where(eq(guests.id, ids.guest));
});

describe("photo intake", () => {
  it("refuses without rights confirmation", async () => {
    for (const rightsConfirmed of [false, undefined, "true"]) {
      await expect(
        requestPhotoUpload({
          placeId: ids.place,
          contentType: "image/jpeg",
          sizeBytes: 1000,
          rightsConfirmed: rightsConfirmed as never,
          submittedBy: { guestId: ids.guest },
        }),
      ).rejects.toMatchObject({ code: "rights_required" });
    }
    expect(await db.select().from(photos).where(eq(photos.placeId, ids.place))).toHaveLength(0);
  });

  it("rejects bad input and unknown places", async () => {
    const base = { placeId: ids.place, contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true, submittedBy: { guestId: ids.guest } };
    await expect(requestPhotoUpload({ ...base, contentType: "image/gif" })).rejects.toMatchObject({ code: "invalid" });
    await expect(requestPhotoUpload({ ...base, sizeBytes: 16 * 1024 * 1024 })).rejects.toMatchObject({ code: "invalid" });
    await expect(requestPhotoUpload({ ...base, sourceUrl: "javascript:alert(1)" })).rejects.toBeInstanceOf(PhotoIntakeError);
    await expect(requestPhotoUpload({ ...base, placeId: crypto.randomUUID() })).rejects.toMatchObject({ code: "place_not_found" });
  });

  it("runs request -> PUT -> confirm -> process, stays pending, strips GPS", async () => {
    const bytes = await jpegWithGps();
    const req = await upload(bytes);
    await confirmPhotoUploaded(req.photoId);
    await processPhoto(req.photoId);
    await processPhoto(req.photoId); // idempotent

    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row.status).toBe("pending");
    expect(row.rightsConfirmedAt).toBeInstanceOf(Date);
    expect(row.processedAt).toBeInstanceOf(Date);
    expect([row.width, row.height]).toEqual([2000, 1000]);
    expect(row.variants.map((v) => v.width)).toEqual([480, 960, 1600]);
    expect(row.blurhash).toMatch(/^data:image\/webp;base64,/);

    const res = await fetch(photoSrc(row, 960));
    expect(res.ok).toBe(true);
    expect(res.headers.get("content-type")).toContain("image/webp");
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect(meta.width).toBe(960);
    expect(meta.exif).toBeUndefined();
    expect(await getObject(row.storageKey)).toHaveLength(bytes.length);
  });

  it("confirm fails when nothing was uploaded", async () => {
    const req = await requestPhotoUpload({
      placeId: ids.place, contentType: "image/png", sizeBytes: 10, rightsConfirmed: true, submittedBy: { guestId: ids.guest },
    });
    photoIds.push(req.photoId);
    await expect(confirmPhotoUploaded(req.photoId)).rejects.toMatchObject({ code: "upload_missing" });
    await expect(confirmPhotoUploaded(crypto.randomUUID())).rejects.toMatchObject({ code: "photo_not_found" });
  });

  it("approves and sets exactly one cover, only for approved photos", async () => {
    const [a, b] = [await upload(await jpegWithGps()), await upload(await jpegWithGps())];
    await Promise.all([processPhoto(a.photoId), processPhoto(b.photoId)]);
    const actor = { staffId: "staff-test" };
    await expect(setCoverPhoto(ids.place, a.photoId, actor)).rejects.toMatchObject({ code: "not_approved" });
    await setPhotoStatus(a.photoId, "approved", actor);
    await setPhotoStatus(b.photoId, "approved", actor);
    await setCoverPhoto(ids.place, a.photoId, actor);
    await setCoverPhoto(ids.place, b.photoId, actor);
    let rows = await db.select().from(photos).where(inArray(photos.id, [a.photoId, b.photoId]));
    expect(rows.filter((r) => r.isCover).map((r) => r.id)).toEqual([b.photoId]);
    await setPhotoStatus(b.photoId, "rejected", actor);
    rows = await db.select().from(photos).where(inArray(photos.id, [a.photoId, b.photoId]));
    expect(rows.some((r) => r.isCover)).toBe(false);
    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, a.photoId));
    expect(audits.map((r) => r.action)).toEqual(expect.arrayContaining(["photo.status", "photo.set_cover"]));
  });

  it("refuses to approve a photo that has not been processed", async () => {
    const req = await upload(await jpegWithGps());
    await expect(setPhotoStatus(req.photoId, "approved", { staffId: "staff-test" })).rejects.toMatchObject({ code: "not_processed" });
    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row.status).toBe("pending");
  });

  it("rejecting removes the public variants but keeps the original", async () => {
    const req = await upload(await jpegWithGps());
    await processPhoto(req.photoId);
    const actor = { staffId: "staff-test" };
    await setPhotoStatus(req.photoId, "approved", actor);
    const key = `public/${ids.place}/${req.photoId}/480.webp`;
    expect(await headObject(key)).not.toBeNull();

    await setPhotoStatus(req.photoId, "rejected", actor);
    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row).toMatchObject({ status: "rejected", variants: [], processedAt: null });
    expect(await headObject(key)).toBeNull();
    expect(await headObject(row.storageKey)).not.toBeNull(); // kept for audit / appeal
    // A processing job still queued from before the rejection must not republish it.
    await processPhoto(req.photoId);
    expect(await headObject(key)).toBeNull();
    await expect(setPhotoStatus(req.photoId, "approved", actor)).rejects.toMatchObject({ code: "not_processed" });
  });

  it("only accepts uploads for pending or approved places", async () => {
    const bytes = 1000;
    const request = () =>
      requestPhotoUpload({ placeId: ids.place, contentType: "image/png", sizeBytes: bytes, rightsConfirmed: true, submittedBy: { guestId: ids.guest } });
    try {
      for (const status of ["rejected", "merged"] as const) {
        await db.update(places).set({ status }).where(eq(places.id, ids.place));
        await expect(request()).rejects.toMatchObject({ code: "place_unavailable" });
      }
      await db.update(places).set({ status: "approved" }).where(eq(places.id, ids.place));
      photoIds.push((await request()).photoId);
    } finally {
      await db.update(places).set({ status: "pending" }).where(eq(places.id, ids.place));
    }
  });

  it("processes through the pg-boss queue", async () => {
    vi.stubEnv("JOBS_DISABLED", "0");
    const req = await upload(await jpegWithGps());
    await confirmPhotoUploaded(req.photoId); // enqueues
    await startWorkers();
    await startWorkers(); // double start is a no-op
    await enqueuePhotoProcessing(req.photoId);
    await vi.waitFor(
      async () => {
        const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
        expect(row.processedAt).not.toBeNull();
      },
      { timeout: 20_000, interval: 500 },
    );
    expect(await headObject(`public/${ids.place}/${req.photoId}/480.webp`)).not.toBeNull();
  }, 30_000);
});
