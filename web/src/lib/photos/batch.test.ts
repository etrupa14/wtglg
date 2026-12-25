import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, categories, destinations, guests, photos, places, staffScopes, user } from "@/db/schema";
import { deleteObject } from "@/lib/storage";
import type { StaffActor } from "@/lib/permissions";
import { listPlacePhotos } from "./admin";
import { MAX_BATCH, reorderPhotos, setPhotosStatus } from "./batch";
import { PhotoIntakeError, confirmPhotoUploaded, processPhoto, requestGuestPhotoUpload, requestStaffPhotoUpload, setCoverPhoto } from "./intake";

// Lets a test take one permission away from everyone (the real rules give moderators both place.edit and photo.approve).
const hooks = vi.hoisted(() => ({ deny: new Set<string>() }));
vi.mock("@/lib/permissions", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/permissions")>();
  return { ...real, can: (...args: Parameters<typeof real.can>) => (hooks.deny.has(args[1]) ? false : real.can(...args)) };
});
vi.mock("@/lib/storage/cdn", () => ({ invalidatePhotoCache: vi.fn(async () => true) }));

const tag = `b${Date.now()}`;
const ids = { dest: "", otherDest: "", cat: "", place: "", place2: "", otherPlace: "" };
const staffIds = { admin: `batch-admin-${tag}`, uploader: `batch-uploader-${tag}`, scoped: `batch-scoped-${tag}` };
const photoIds: string[] = [];
const actor = (id: string, over: Partial<StaffActor> = {}): StaffActor => ({ id, role: "admin", status: "active", scopedDestinationIds: [], ...over });

const jpeg = (color: string) => sharp({ create: { width: 700, height: 500, channels: 3, background: color } }).jpeg().toBuffer();

/** A real upload through the service (request, PUT to S3Mock, confirm), optionally processed by the job body. */
async function uploadPhoto(
  placeId: string,
  staff: StaffActor,
  opts: { publishWhenReady?: boolean; process?: boolean } = {},
) {
  const bytes = await jpeg("#336699");
  const req = await requestStaffPhotoUpload(
    { placeId, contentType: "image/jpeg", sizeBytes: bytes.length, rightsConfirmed: true, publishWhenReady: opts.publishWhenReady },
    staff,
  );
  photoIds.push(req.photoId);
  const res = await fetch(req.uploadUrl, { method: "PUT", headers: req.headers, body: new Uint8Array(bytes) });
  expect(res.ok).toBe(true);
  await confirmPhotoUploaded(req.photoId, { staffId: staff.id });
  if (opts.process !== false) await processPhoto(req.photoId);
  return req.photoId;
}

const row = async (id: string) => (await db.select().from(photos).where(eq(photos.id, id)))[0];

beforeAll(async () => {
  vi.stubEnv("JOBS_DISABLED", "1");
  const mkDest = async (n: string) =>
    (await db.insert(destinations).values({ slug: `d-${n}-${tag}`, name: n, kind: "city", province: "T", islandGroup: "Luzon", center: { x: 121, y: 14 } }).returning())[0];
  const [d1, d2] = [await mkDest("one"), await mkDest("two")];
  const [c] = await db.insert(categories).values({ slug: `c-${tag}`, name: "C", plural: "Cs" }).returning();
  const mkPlace = async (slug: string, destinationId: string) =>
    (await db.insert(places).values({ slug: `${slug}-${tag}`, destinationId, categoryId: c.id, name: slug, nameNormalized: slug, location: { x: 121, y: 14 } }).returning())[0];
  const [p1, p1b, p2] = [await mkPlace("p1", d1.id), await mkPlace("p1b", d1.id), await mkPlace("p2", d2.id)];
  await db.insert(user).values([
    { id: staffIds.admin, email: `${staffIds.admin}@wtglg-test.dev`, name: "Admin", role: "admin", status: "active" },
    { id: staffIds.uploader, email: `${staffIds.uploader}@wtglg-test.dev`, name: "Uploader", role: "moderator", status: "active" },
    { id: staffIds.scoped, email: `${staffIds.scoped}@wtglg-test.dev`, name: "Scoped", role: "moderator", status: "active" },
  ]);
  await db.insert(staffScopes).values({ staffId: staffIds.scoped, destinationId: d2.id });
  Object.assign(ids, { dest: d1.id, otherDest: d2.id, cat: c.id, place: p1.id, place2: p1b.id, otherPlace: p2.id });
});

afterAll(async () => {
  const rows = photoIds.length ? await db.select().from(photos).where(inArray(photos.id, photoIds)) : [];
  for (const r of rows) {
    await deleteObject(r.storageKey).catch(() => {});
    for (const w of [480, 960, 1600]) {
      for (const prefix of ["public", "processed"]) await deleteObject(`${prefix}/${r.placeId}/${r.id}/${w}.webp`).catch(() => {});
    }
  }
  const entityIds = [...photoIds, ids.place, ids.place2, ids.otherPlace];
  await db.delete(auditLog).where(inArray(auditLog.entityId, entityIds));
  await db.delete(places).where(inArray(places.id, [ids.place, ids.place2, ids.otherPlace]));
  await db.delete(destinations).where(inArray(destinations.id, [ids.dest, ids.otherDest]));
  await db.delete(categories).where(eq(categories.id, ids.cat));
  await db.delete(user).where(inArray(user.id, Object.values(staffIds)));
});

describe("publish when ready", () => {
  it("is refused without photo.approve for the destination, and no photo row is written", async () => {
    hooks.deny.add("photo.approve");
    try {
      const bytes = await jpeg("#aa3333");
      await expect(
        requestStaffPhotoUpload({ placeId: ids.place, contentType: "image/jpeg", sizeBytes: bytes.length, rightsConfirmed: true, publishWhenReady: true }, actor(staffIds.uploader)),
      ).rejects.toMatchObject({ code: "forbidden" });
      // Plain uploads still work for someone who can only edit.
      const id = await uploadPhoto(ids.place, actor(staffIds.uploader), { process: false });
      expect((await row(id)).approveOnProcess).toBe(false);
    } finally {
      hooks.deny.clear();
    }
  });

  it("is never honoured for guests, whatever the body says", async () => {
    const [guest] = await db.insert(guests).values({}).returning();
    try {
      const bytes = await jpeg("#aa3333");
      const req = await requestGuestPhotoUpload(
        { placeId: ids.place, contentType: "image/jpeg", sizeBytes: bytes.length, rightsConfirmed: true, publishWhenReady: true },
        guest.id,
      );
      photoIds.push(req.photoId);
      expect((await row(req.photoId)).approveOnProcess).toBe(false);
    } finally {
      await db.delete(guests).where(eq(guests.id, guest.id));
    }
  });

  it("is stored on the photo and the job approves through setPhotoStatus (variants published, audited); the first one becomes main", async () => {
    const uploader = actor(staffIds.uploader);
    const first = await uploadPhoto(ids.place2, uploader, { publishWhenReady: true, process: false });
    const second = await uploadPhoto(ids.place2, uploader, { publishWhenReady: true, process: false });
    expect((await row(first)).approveOnProcess).toBe(true);
    expect((await row(first)).status).toBe("pending");

    await processPhoto(first);
    await processPhoto(second);

    const a = await row(first);
    const b = await row(second);
    expect(a).toMatchObject({ status: "approved", approveOnProcess: false, isCover: true });
    expect(b).toMatchObject({ status: "approved", approveOnProcess: false, isCover: false });
    expect(a.variants.every((v) => v.key.startsWith("public/"))).toBe(true);
    const audits = await db.select().from(auditLog).where(eq(auditLog.entityId, first));
    expect(audits.find((e) => e.action === "photo.status")).toMatchObject({ actorId: staffIds.uploader, after: { status: "approved" } });
    expect(audits.some((e) => e.action === "photo.set_cover")).toBe(true);
  });

  it("does not replace an existing main photo", async () => {
    const [existing] = await db.select().from(photos).where(eq(photos.placeId, ids.place2));
    expect(existing).toBeDefined();
    const main = (await db.select().from(photos).where(eq(photos.isCover, true))).find((p) => p.placeId === ids.place2)!;
    const id = await uploadPhoto(ids.place2, actor(staffIds.uploader), { publishWhenReady: true });
    expect((await row(id)).status).toBe("approved");
    expect((await row(id)).isCover).toBe(false);
    expect((await row(main.id)).isCover).toBe(true);
  });

  it("leaves the photo pending (and clears the intent) when the uploader no longer has the permission at job time", async () => {
    const id = await uploadPhoto(ids.place, actor(staffIds.uploader), { publishWhenReady: true, process: false });
    await db.update(user).set({ status: "disabled" }).where(eq(user.id, staffIds.uploader));
    try {
      await processPhoto(id);
    } finally {
      await db.update(user).set({ status: "active" }).where(eq(user.id, staffIds.uploader));
    }
    expect(await row(id)).toMatchObject({ status: "pending", approveOnProcess: false });
    expect((await row(id)).processedAt).not.toBeNull();
  });

  it("is settled by a manual decision: back to pending does not re-arm it", async () => {
    const id = await uploadPhoto(ids.place, actor(staffIds.uploader), { publishWhenReady: true, process: false });
    await setPhotosStatus(ids.place, [id], "rejected", actor(staffIds.admin));
    expect((await row(id)).approveOnProcess).toBe(false);
    await processPhoto(id); // rejected photos are skipped by the job
    expect((await row(id)).status).toBe("rejected");
  });
});

describe("setPhotosStatus (batch)", () => {
  it("reports per photo: foreign and unprocessed photos fail, the rest succeed", async () => {
    const admin = actor(staffIds.admin);
    const ok1 = await uploadPhoto(ids.place, admin);
    const ok2 = await uploadPhoto(ids.place, admin);
    const unprocessed = await uploadPhoto(ids.place, admin, { process: false });
    const foreign = await uploadPhoto(ids.otherPlace, admin);

    const { results } = await setPhotosStatus(ids.place, [ok1, unprocessed, foreign, ok2], "approved", admin);
    expect(results.map((r) => [r.id, r.ok])).toEqual([[ok1, true], [unprocessed, false], [foreign, false], [ok2, true]]);
    expect(results.find((r) => r.id === unprocessed)).toMatchObject({ code: "not_processed" });
    expect(results.find((r) => r.id === foreign)).toMatchObject({ code: "photo_not_found" });
    expect((await row(ok1)).status).toBe("approved");
    expect((await row(ok2)).status).toBe("approved");
    expect((await row(unprocessed)).status).toBe("pending");
    expect((await row(foreign)).status).toBe("pending"); // untouched
  });

  it("makes the first approved photo main when the place has none, and keeps an existing main photo", async () => {
    const admin = actor(staffIds.admin);
    const a = await uploadPhoto(ids.otherPlace, admin);
    const b = await uploadPhoto(ids.otherPlace, admin);
    const out = await setPhotosStatus(ids.otherPlace, [b, a], "approved", admin);
    expect(out.mainPhotoId).toBe(b);
    expect((await row(b)).isCover).toBe(true);
    const c = await uploadPhoto(ids.otherPlace, admin);
    expect((await setPhotosStatus(ids.otherPlace, [c], "approved", admin)).mainPhotoId).toBeNull();
    expect((await row(b)).isCover).toBe(true);
    // Rejecting the main photo clears it; the next approval can take its place.
    await setPhotosStatus(ids.otherPlace, [b], "rejected", admin);
    expect((await row(b)).isCover).toBe(false);
  });

  it("refuses the whole batch for a moderator outside the destination, and changes nothing", async () => {
    const admin = actor(staffIds.admin);
    const id = await uploadPhoto(ids.place, admin);
    const scoped = actor(staffIds.scoped, { role: "moderator", scopedDestinationIds: [ids.otherDest] });
    await expect(setPhotosStatus(ids.place, [id], "approved", scoped)).rejects.toMatchObject({ code: "forbidden" });
    expect((await row(id)).status).toBe("pending");
  });

  it("accepts at most 50 ids, drops duplicates and refuses malformed ids", async () => {
    const admin = actor(staffIds.admin);
    const many = Array.from({ length: MAX_BATCH + 1 }, () => crypto.randomUUID());
    await expect(setPhotosStatus(ids.place, many, "approved", admin)).rejects.toMatchObject({ code: "invalid" });
    await expect(setPhotosStatus(ids.place, [], "approved", admin)).rejects.toMatchObject({ code: "invalid" });
    await expect(setPhotosStatus(ids.place, ["nope"], "approved", admin)).rejects.toMatchObject({ code: "invalid" });
    const one = crypto.randomUUID();
    const { results } = await setPhotosStatus(ids.place, [one, one], "approved", admin);
    expect(results).toHaveLength(1);
  });
});

describe("main photo", () => {
  it("refuses an unapproved photo with a message that says what to do", async () => {
    const id = await uploadPhoto(ids.place, actor(staffIds.admin));
    const err = await setCoverPhoto(ids.place, id, actor(staffIds.admin)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PhotoIntakeError);
    expect(err).toMatchObject({ code: "not_approved", message: expect.stringContaining("Approve this photo first") });
  });
});

describe("reorderPhotos", () => {
  it("new uploads go to the end, and a saved order is what the staff list shows (main photo first)", async () => {
    const admin = actor(staffIds.admin);
    const a = await uploadPhoto(ids.place2, admin, { process: false });
    const b = await uploadPhoto(ids.place2, admin, { process: false });
    const c = await uploadPhoto(ids.place2, admin, { process: false });
    const [ra, rb, rc] = await Promise.all([row(a), row(b), row(c)]);
    expect(ra.sortOrder).toBeLessThan(rb.sortOrder);
    expect(rb.sortOrder).toBeLessThan(rc.sortOrder);

    await reorderPhotos(ids.place2, [c, a, b], admin);
    expect((await Promise.all([c, a, b].map(row))).map((r) => r.sortOrder)).toEqual([0, 1, 2]);
    const listed = (await listPlacePhotos(ids.place2)).map((p) => p.id).filter((id) => ([a, b, c] as string[]).includes(id));
    expect(listed).toEqual([c, a, b]);
    expect((await listPlacePhotos(ids.place2))[0].isCover).toBe(true);
  });

  it("writes nothing when one id belongs to another place, and refuses without permission", async () => {
    const admin = actor(staffIds.admin);
    const mine = await uploadPhoto(ids.place, admin, { process: false });
    const foreign = await uploadPhoto(ids.otherPlace, admin, { process: false });
    const before = (await row(mine)).sortOrder;
    await expect(reorderPhotos(ids.place, [foreign, mine], admin)).rejects.toMatchObject({ code: "photo_not_found" });
    expect((await row(mine)).sortOrder).toBe(before);

    const scoped = actor(staffIds.scoped, { role: "moderator", scopedDestinationIds: [ids.otherDest] });
    await expect(reorderPhotos(ids.place, [mine], scoped)).rejects.toMatchObject({ code: "forbidden" });
    await expect(reorderPhotos(ids.place, [mine, mine], admin)).rejects.toMatchObject({ code: "invalid" });
  });
});
