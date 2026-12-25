import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, categories, destinations, guests, photos, places, user } from "@/db/schema";
import { photoSrc } from "@/lib/photos/url";
import { deleteObject, getObject, headObject } from "@/lib/storage";
import { RETENTION_CRON, RETENTION_QUEUE, enqueuePhotoProcessing, getBoss, startWorkers, stopJobs } from "@/lib/jobs";
import {
  PhotoIntakeError,
  confirmPhotoUploaded,
  processPhoto,
  requestGuestPhotoUpload,
  requestStaffPhotoUpload,
  setCoverPhoto,
  setPhotoStatus,
} from "./intake";
import type { StaffActor } from "@/lib/permissions";

// Pass-through wrapper so a test can run code at the moment processPhoto reads the original
// (i.e. while a processing job is "in flight"), which makes the race below deterministic.
const hooks = vi.hoisted(() => ({ afterGetObject: null as null | (() => Promise<void>) }));
vi.mock("@/lib/storage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...real,
    getObject: async (key: string) => {
      const bytes = await real.getObject(key);
      await hooks.afterGetObject?.();
      return bytes;
    },
  };
});

// Spies that still call the real thing: how often a photo was queued, and when the CDN cache was invalidated.
vi.mock("@/lib/jobs", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/jobs")>();
  return { ...real, enqueuePhotoProcessing: vi.fn(real.enqueuePhotoProcessing) };
});
vi.mock("@/lib/storage/cdn", () => ({ invalidatePhotoCache: vi.fn(async () => true) }));
import { invalidatePhotoCache } from "@/lib/storage/cdn";

const tag = `t${Date.now()}`;
const ids = { destination: "", category: "", place: "", guest: "" };
const photoIds: string[] = [];
const staffUserIds = [`staff-uploader-${tag}`, `staff-owner-${tag}`, `staff-other-${tag}`];
const staff = (over: Partial<StaffActor> = {}): StaffActor => ({ id: "staff-test", role: "admin", status: "active", scopedDestinationIds: [], ...over });
const publicKey = (photoId: string, w: number) => `public/${ids.place}/${photoId}/${w}.webp`;
const processedKey = (photoId: string, w: number) => `processed/${ids.place}/${photoId}/${w}.webp`;

async function jpegWithGps() {
  return sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#e67e22" } })
    .withMetadata({ exif: { IFD3: { GPSLatitudeRef: "N", GPSLatitude: "14/1 35/1 0/1" } } })
    .jpeg()
    .toBuffer();
}

async function upload(bytes: Buffer, contentType = "image/jpeg") {
  const req = await requestGuestPhotoUpload(
    { placeId: ids.place, contentType, sizeBytes: bytes.length, rightsConfirmed: true, credit: "Test" },
    ids.guest,
  );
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
  await db.insert(user).values(staffUserIds.map((id) => ({ id, email: `${id}@wtglg-test.dev`, name: "Photo Staff" })));
  Object.assign(ids, { destination: d.id, category: c.id, place: p.id, guest: g.id });
});

afterAll(async () => {
  await stopJobs();
  const rows = photoIds.length ? await db.select().from(photos).where(inArray(photos.id, photoIds)) : [];
  for (const r of rows) {
    await deleteObject(r.storageKey).catch(() => {});
    for (const w of [480, 960, 1600]) {
      await deleteObject(publicKey(r.id, w)).catch(() => {});
      await deleteObject(processedKey(r.id, w)).catch(() => {});
    }
  }
  if (photoIds.length) await db.delete(auditLog).where(inArray(auditLog.entityId, photoIds));
  if (ids.place) await db.delete(places).where(eq(places.id, ids.place)); // cascades photos
  if (ids.category) await db.delete(categories).where(eq(categories.id, ids.category));
  if (ids.destination) await db.delete(destinations).where(eq(destinations.id, ids.destination));
  await db.delete(user).where(inArray(user.id, staffUserIds));
  if (ids.guest) await db.delete(guests).where(eq(guests.id, ids.guest));
});

describe("photo intake", () => {
  it("refuses without rights confirmation", async () => {
    for (const rightsConfirmed of [false, undefined, "true"]) {
      await expect(
        requestGuestPhotoUpload(
          { placeId: ids.place, contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: rightsConfirmed as never },
          ids.guest,
        ),
      ).rejects.toMatchObject({ code: "rights_required" });
    }
    expect(await db.select().from(photos).where(eq(photos.placeId, ids.place))).toHaveLength(0);
  });

  it("rejects bad input and unknown places", async () => {
    const base = { placeId: ids.place, contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true };
    const req = (input: object, guestId = ids.guest) => requestGuestPhotoUpload(input as never, guestId);
    await expect(req({ ...base, contentType: "image/gif" })).rejects.toMatchObject({ code: "invalid" });
    await expect(req({ ...base, sizeBytes: 16 * 1024 * 1024 })).rejects.toMatchObject({ code: "invalid" });
    await expect(req({ ...base, sourceUrl: "javascript:alert(1)" })).rejects.toBeInstanceOf(PhotoIntakeError);
    await expect(req({ ...base, placeId: crypto.randomUUID() })).rejects.toMatchObject({ code: "place_not_found" });
    await expect(req(base, "not-a-uuid")).rejects.toMatchObject({ code: "invalid" });
  });

  it("never takes the submitter from the request body", async () => {
    const base = { placeId: ids.place, contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true };
    for (const extra of [{ submittedBy: { staffId: "admin-1" } }, { staffId: "admin-1" }, { submittedByStaffId: "admin-1" }, { guestId: crypto.randomUUID() }]) {
      await expect(requestGuestPhotoUpload({ ...base, ...extra } as never, ids.guest)).rejects.toMatchObject({ code: "invalid" });
    }
    const req = await requestGuestPhotoUpload(base, ids.guest);
    photoIds.push(req.photoId);
    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row).toMatchObject({ submittedByGuestId: ids.guest, submittedByStaffId: null });
  });

  it("staff uploads are attributed to the verified actor and respect scopes", async () => {
    const base = { placeId: ids.place, contentType: "image/png", sizeBytes: 1000, rightsConfirmed: true };
    const req = await requestStaffPhotoUpload(base, staff({ id: staffUserIds[0] }));
    photoIds.push(req.photoId);
    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row).toMatchObject({ submittedByStaffId: staffUserIds[0], submittedByGuestId: null });
    await expect(requestStaffPhotoUpload(base, staff({ role: "moderator", scopedDestinationIds: [crypto.randomUUID()] }))).rejects.toMatchObject({ code: "forbidden" });
    await expect(requestStaffPhotoUpload(base, staff({ status: "disabled" }))).rejects.toMatchObject({ code: "forbidden" });
  });

  it("runs request -> PUT -> confirm -> process, stays pending, strips GPS", async () => {
    const bytes = await jpegWithGps();
    const req = await upload(bytes);
    await confirmPhotoUploaded(req.photoId, { guestId: ids.guest });
    await processPhoto(req.photoId);
    await processPhoto(req.photoId); // idempotent

    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row.status).toBe("pending");
    expect(row.rightsConfirmedAt).toBeInstanceOf(Date);
    expect(row.processedAt).toBeInstanceOf(Date);
    expect([row.width, row.height]).toEqual([2000, 1000]);
    expect(row.variants.map((v) => v.width)).toEqual([480, 960, 1600]);
    expect(row.blurhash).toMatch(/^data:image\/webp;base64,/);
    // Private until approved: nothing under public/ yet.
    expect(row.variants.every((v) => v.key.startsWith(`processed/${ids.place}/${req.photoId}/`))).toBe(true);
    expect(await headObject(publicKey(req.photoId, 480))).toBeNull();

    await setPhotoStatus(req.photoId, "approved", staff());
    const [approved] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(approved.variants.map((v) => v.key)).toEqual([480, 960, 1600].map((w) => publicKey(req.photoId, w)));
    const res = await fetch(photoSrc(approved, 960));
    expect(res.ok).toBe(true);
    expect(res.headers.get("content-type")).toContain("image/webp");
    expect(res.headers.get("cache-control")).toContain("immutable");
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    expect(meta.width).toBe(960);
    expect(meta.exif).toBeUndefined();
    // The private original is re-saved without metadata, so it no longer carries GPS either.
    const originalMeta = await sharp(await getObject(row.storageKey)).metadata();
    expect(originalMeta.format).toBe("jpeg");
    expect(originalMeta.exif).toBeUndefined();
  });

  it("confirm fails when nothing was uploaded", async () => {
    const req = await requestGuestPhotoUpload({ placeId: ids.place, contentType: "image/png", sizeBytes: 10, rightsConfirmed: true }, ids.guest);
    photoIds.push(req.photoId);
    const owner = { guestId: ids.guest };
    await expect(confirmPhotoUploaded(req.photoId, owner)).rejects.toMatchObject({ code: "upload_missing" });
    await expect(confirmPhotoUploaded(crypto.randomUUID(), owner)).rejects.toMatchObject({ code: "photo_not_found" });
  });

  it("confirm is one-shot: a second confirm is refused and doesn't queue again", async () => {
    const req = await upload(await jpegWithGps());
    const queued = vi.mocked(enqueuePhotoProcessing);
    queued.mockClear();
    await confirmPhotoUploaded(req.photoId, { guestId: ids.guest });
    await expect(confirmPhotoUploaded(req.photoId, { guestId: ids.guest })).rejects.toMatchObject({ code: "already_confirmed" });
    expect(queued).toHaveBeenCalledTimes(1);
    // Concurrent confirms: exactly one wins.
    const req2 = await upload(await jpegWithGps());
    queued.mockClear();
    const results = await Promise.allSettled([1, 2, 3].map(() => confirmPhotoUploaded(req2.photoId, { guestId: ids.guest })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(queued).toHaveBeenCalledTimes(1);
    const [row] = await db.select().from(photos).where(eq(photos.id, req2.photoId));
    expect(row.confirmedAt).toBeInstanceOf(Date);
  });

  it("confirm after approval is refused, so an approved photo's file can't be swapped", async () => {
    const req = await upload(await jpegWithGps());
    await confirmPhotoUploaded(req.photoId, { guestId: ids.guest });
    await processPhoto(req.photoId);
    await setPhotoStatus(req.photoId, "approved", staff());
    // The uploader's presigned URL is still valid for ten minutes: put different bytes, then try to confirm.
    const evil = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).png().toBuffer();
    await fetch(req.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: new Uint8Array(evil) });
    const queued = vi.mocked(enqueuePhotoProcessing);
    queued.mockClear();
    await expect(confirmPhotoUploaded(req.photoId, { guestId: ids.guest })).rejects.toMatchObject({ code: "already_confirmed" });
    expect(queued).not.toHaveBeenCalled();
    // Never confirmed but already approved (e.g. a staff-side decision): still refused.
    const [other] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    await db.update(photos).set({ confirmedAt: null, processedAt: null }).where(eq(photos.id, other.id));
    await expect(confirmPhotoUploaded(req.photoId, { guestId: ids.guest })).rejects.toMatchObject({ code: "already_confirmed" });
    expect(queued).not.toHaveBeenCalled();
  });

  it("signs the content type (real S3 rejects another type; S3Mock doesn't verify signatures, so check the signature and a real PUT)", async () => {
    const bytes = await jpegWithGps();
    const req = await requestGuestPhotoUpload({ placeId: ids.place, contentType: "image/jpeg", sizeBytes: bytes.length, rightsConfirmed: true }, ids.guest);
    photoIds.push(req.photoId);
    expect(new URL(req.uploadUrl).searchParams.get("X-Amz-SignedHeaders")).toContain("content-type");
    expect(req.headers).toEqual({ "Content-Type": "image/jpeg" });
    const right = await fetch(req.uploadUrl, { method: "PUT", headers: req.headers, body: new Uint8Array(bytes) });
    expect(right.ok).toBe(true);
  });

  it("only the submitter can confirm an upload", async () => {
    const req = await upload(await jpegWithGps()); // submitted by ids.guest
    for (const other of [{ guestId: crypto.randomUUID() }, { staffId: staffUserIds[2] }]) {
      await expect(confirmPhotoUploaded(req.photoId, other)).rejects.toMatchObject({ code: "photo_not_found" });
    }
    const staffReq = await requestStaffPhotoUpload({ placeId: ids.place, contentType: "image/png", sizeBytes: 10, rightsConfirmed: true }, staff({ id: staffUserIds[1] }));
    photoIds.push(staffReq.photoId);
    await expect(confirmPhotoUploaded(staffReq.photoId, { guestId: ids.guest })).rejects.toMatchObject({ code: "photo_not_found" });
    await expect(confirmPhotoUploaded(staffReq.photoId, { staffId: staffUserIds[2] })).rejects.toMatchObject({ code: "photo_not_found" });
    await expect(confirmPhotoUploaded(staffReq.photoId, { staffId: staffUserIds[1] })).rejects.toMatchObject({ code: "upload_missing" }); // owner passes the check
    await expect(confirmPhotoUploaded(req.photoId, { guestId: ids.guest })).resolves.toBeUndefined();
  });

  it("approves and sets exactly one cover, only for approved photos", async () => {
    const [a, b] = [await upload(await jpegWithGps()), await upload(await jpegWithGps())];
    await Promise.all([processPhoto(a.photoId), processPhoto(b.photoId)]);
    const actor = staff();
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

  it("taking an approved photo back to pending also invalidates the CDN; a pending one never does", async () => {
    const req = await upload(await jpegWithGps());
    await processPhoto(req.photoId);
    const invalidate = vi.mocked(invalidatePhotoCache);
    invalidate.mockClear();
    await setPhotoStatus(req.photoId, "rejected", staff()); // pending -> rejected: never public
    expect(invalidate).not.toHaveBeenCalled();
    const second = await upload(await jpegWithGps());
    await processPhoto(second.photoId);
    await setPhotoStatus(second.photoId, "approved", staff());
    await setPhotoStatus(second.photoId, "pending", staff());
    expect(invalidate).toHaveBeenCalledExactlyOnceWith(ids.place, second.photoId);
  });

  it("refuses to approve a photo that has not been processed", async () => {
    const req = await upload(await jpegWithGps());
    await expect(setPhotoStatus(req.photoId, "approved", staff())).rejects.toMatchObject({ code: "not_processed" });
    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row.status).toBe("pending");
  });

  it("rejecting removes every processed copy but keeps the original", async () => {
    const req = await upload(await jpegWithGps());
    await processPhoto(req.photoId);
    const actor = staff();
    const invalidate = vi.mocked(invalidatePhotoCache);
    invalidate.mockClear();
    await setPhotoStatus(req.photoId, "approved", actor);
    expect(invalidate).not.toHaveBeenCalled(); // publishing needs no invalidation
    const key = publicKey(req.photoId, 480);
    expect(await headObject(key)).not.toBeNull();
    expect(await headObject(processedKey(req.photoId, 480))).not.toBeNull(); // the private copy stays while approved

    await setPhotoStatus(req.photoId, "rejected", actor);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith(ids.place, req.photoId);
    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row).toMatchObject({ status: "rejected", variants: [], processedAt: null });
    expect(await headObject(key)).toBeNull();
    expect(await headObject(processedKey(req.photoId, 480))).toBeNull();
    expect(await headObject(row.storageKey)).not.toBeNull(); // kept for audit / appeal
    // A processing job still queued from before the rejection must not regenerate it.
    await processPhoto(req.photoId);
    expect(await headObject(key)).toBeNull();
    expect(await headObject(processedKey(req.photoId, 480))).toBeNull();
    await expect(setPhotoStatus(req.photoId, "approved", actor)).rejects.toMatchObject({ code: "not_processed" });
  });

  it("rejecting a photo that was never approved also cleans up its private copies", async () => {
    const req = await upload(await jpegWithGps());
    await processPhoto(req.photoId);
    await setPhotoStatus(req.photoId, "rejected", staff());
    expect(await headObject(processedKey(req.photoId, 480))).toBeNull();
  });

  it("moving an approved photo back to pending unpublishes it", async () => {
    const req = await upload(await jpegWithGps());
    await processPhoto(req.photoId);
    await setPhotoStatus(req.photoId, "approved", staff());
    expect(await headObject(publicKey(req.photoId, 960))).not.toBeNull();
    await setPhotoStatus(req.photoId, "pending", staff());
    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row.status).toBe("pending");
    expect(row.variants.every((v) => v.key.startsWith("processed/"))).toBe(true);
    expect(await headObject(publicKey(req.photoId, 960))).toBeNull();
    expect(await headObject(processedKey(req.photoId, 960))).not.toBeNull();
    await setPhotoStatus(req.photoId, "approved", staff()); // and can be published again
    expect(await headObject(publicKey(req.photoId, 960))).not.toBeNull();
  });

  it("re-processing an approved photo keeps it served", async () => {
    const req = await upload(await jpegWithGps());
    await processPhoto(req.photoId);
    await setPhotoStatus(req.photoId, "approved", staff());
    await processPhoto(req.photoId);
    const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
    expect(row.variants.every((v) => v.key.startsWith("public/"))).toBe(true);
    expect((await fetch(photoSrc(row, 480))).ok).toBe(true);
  });

  describe("decision while a processing job is running", () => {
    afterEach(() => {
      hooks.afterGetObject = null;
    });

    it("rejecting during re-processing of an approved photo does not republish it", async () => {
      const req = await upload(await jpegWithGps());
      await processPhoto(req.photoId);
      await setPhotoStatus(req.photoId, "approved", staff());
      hooks.afterGetObject = () => setPhotoStatus(req.photoId, "rejected", staff());
      await processPhoto(req.photoId);
      const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
      expect(row).toMatchObject({ status: "rejected", variants: [], processedAt: null });
      for (const w of [480, 960]) {
        expect(await headObject(publicKey(req.photoId, w))).toBeNull();
        expect(await headObject(processedKey(req.photoId, w))).toBeNull();
      }
    });

    it("unpublishing during re-processing keeps the photo private", async () => {
      const req = await upload(await jpegWithGps());
      await processPhoto(req.photoId);
      await setPhotoStatus(req.photoId, "approved", staff());
      hooks.afterGetObject = () => setPhotoStatus(req.photoId, "pending", staff());
      await processPhoto(req.photoId);
      const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
      expect(row.status).toBe("pending");
      expect(row.variants.length).toBeGreaterThan(0);
      expect(row.variants.every((v) => v.key.startsWith("processed/"))).toBe(true);
      expect(await headObject(publicKey(req.photoId, 480))).toBeNull();
    });

    it("approving during first processing publishes the result, not stale private keys", async () => {
      const req = await upload(await jpegWithGps());
      await processPhoto(req.photoId); // processed once so it can be approved
      hooks.afterGetObject = () => setPhotoStatus(req.photoId, "approved", staff());
      await processPhoto(req.photoId); // started as pending, approved meanwhile
      const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
      expect(row.status).toBe("approved");
      expect(row.variants.every((v) => v.key.startsWith("public/"))).toBe(true);
      expect((await fetch(photoSrc(row, 480))).ok).toBe(true);
    });
  });

  describe("moderation permissions", () => {
    async function processed() {
      const req = await upload(await jpegWithGps());
      await processPhoto(req.photoId);
      return req.photoId;
    }
    const status = async (photoId: string) => (await db.select().from(photos).where(eq(photos.id, photoId)))[0];
    const outsider = staff({ id: "mod-out", role: "moderator", scopedDestinationIds: [crypto.randomUUID()] });

    it("refuses actors who may not approve photos here, changing nothing", async () => {
      const photoId = await processed();
      const denied = [
        outsider, // scoped to another destination
        staff({ status: "disabled" }),
        staff({ status: "invited" }),
        staff({ role: "moderator", status: "disabled" }),
      ];
      for (const actor of denied) {
        await expect(setPhotoStatus(photoId, "approved", actor)).rejects.toMatchObject({ code: "forbidden" });
        await expect(setCoverPhoto(ids.place, photoId, actor)).rejects.toMatchObject({ code: "forbidden" });
      }
      expect((await status(photoId)).status).toBe("pending");
      expect(await headObject(publicKey(photoId, 480))).toBeNull();
      expect((await db.select().from(auditLog).where(eq(auditLog.entityId, photoId))).filter((a) => a.action === "photo.status")).toHaveLength(0);
    });

    it("lets moderators scoped to this destination, and unscoped ones, moderate", async () => {
      const a = await processed();
      const b = await processed();
      const scoped = staff({ id: "mod-in", role: "moderator", scopedDestinationIds: [ids.destination] });
      await setPhotoStatus(a, "approved", scoped);
      await setCoverPhoto(ids.place, a, scoped);
      await setPhotoStatus(b, "approved", staff({ id: "mod-open", role: "moderator" }));
      expect(await status(a)).toMatchObject({ status: "approved", isCover: true });
      expect((await status(b)).status).toBe("approved");
    });

    it("cannot be used to unreject across destinations either", async () => {
      const photoId = await processed();
      await setPhotoStatus(photoId, "rejected", staff());
      await expect(setPhotoStatus(photoId, "pending", outsider)).rejects.toMatchObject({ code: "forbidden" });
      expect((await status(photoId)).status).toBe("rejected");
    });
  });

  it("only accepts uploads for pending or approved places", async () => {
    const bytes = 1000;
    const request = () =>
      requestGuestPhotoUpload({ placeId: ids.place, contentType: "image/png", sizeBytes: bytes, rightsConfirmed: true }, ids.guest);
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
    await confirmPhotoUploaded(req.photoId, { guestId: ids.guest }); // enqueues
    await startWorkers();
    await startWorkers(); // double start is a no-op
    // The daily retention job is scheduled by the same start.
    const schedules = await (await getBoss()).getSchedules();
    expect(schedules.filter((s) => s.name === RETENTION_QUEUE)).toMatchObject([{ cron: RETENTION_CRON }]);
    await enqueuePhotoProcessing(req.photoId);
    await vi.waitFor(
      async () => {
        const [row] = await db.select().from(photos).where(eq(photos.id, req.photoId));
        expect(row.processedAt).not.toBeNull();
      },
      { timeout: 20_000, interval: 500 },
    );
    expect(await headObject(processedKey(req.photoId, 480))).not.toBeNull();
    expect(await headObject(publicKey(req.photoId, 480))).toBeNull(); // still pending: not public
  }, 30_000);
});
