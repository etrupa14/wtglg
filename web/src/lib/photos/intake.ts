import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { destinations, photos, places, type PhotoVariant } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { can, canEditPlace, type PlaceAccess, type StaffActor } from "@/lib/permissions";
import { loadStaffActor } from "./actor";
import { revalidatePublicData } from "@/lib/data";
import { enqueueSeoRefresh } from "@/lib/seo/queue";
import { cleanOriginal, processImage } from "@/lib/images";
import { enqueuePhotoProcessing } from "@/lib/jobs";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_UPLOAD_BYTES,
  createUploadUrl,
  deleteObject,
  copyObject,
  getObject,
  headObject,
  isAllowedImageType,
  originalKey,
  processedVariantKey,
  putObject,
  variantKey,
} from "@/lib/storage";
import { invalidatePhotoCache } from "@/lib/storage/cdn";
import { PHOTO_SOURCES, creditFor, needsChecklist } from "./source";

export class PhotoIntakeError extends Error {
  constructor(
    readonly code: "rights_required" | "invalid" | "place_not_found" | "photo_not_found" | "upload_missing" | "upload_invalid" | "not_approved" | "not_processed" | "place_unavailable" | "forbidden" | "already_confirmed" | "checklist_required",
    message: string,
  ) {
    super(message);
    this.name = "PhotoIntakeError";
  }
}

// What the client may send. `.strict()` on purpose: a body that carries `submittedBy`, `staffId` or
// anything else we don't list is rejected, never silently merged in.
const requestSchema = z.strictObject({
  placeId: z.uuid(),
  contentType: z.enum(ALLOWED_IMAGE_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  caption: z.string().trim().max(300).optional(),
  credit: z.string().trim().max(200).optional(),
  sourceUrl: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  /** Where staff say it came from ("Where's this from?"). Staff only. */
  source: z.enum(PHOTO_SOURCES).optional(),
});

export type PhotoUploadRequest = Omit<z.input<typeof requestSchema>, "contentType"> & {
  contentType: string;
  /** Must be literally `true`: the "I took this photo, or have the owner's permission" checkbox. */
  rightsConfirmed: boolean;
  /**
   * Staff only, and only with photo.approve for the place's destination: approve the photo automatically
   * once processing has finished ("Publish when ready"). Refused (`forbidden`) otherwise; ignored for guests.
   */
  publishWhenReady?: boolean;
  /**
   * Staff only: "I checked this" on the checklist shown for photos taken from the business's socials or website.
   * Must be literally `true` when `source` is facebook, instagram, threads or website (`checklist_required`).
   */
  checklistConfirmed?: boolean;
};

/**
 * Who submitted a photo. SERVER-ONLY: build it from a verified identity (the guest cookie, or the
 * staff member from `requireStaff()`), never from request input. Not accepted by the upload request
 * functions; only `confirmPhotoUploaded` takes it, to check ownership.
 */
export type PhotoSubmitter = { guestId: string } | { staffId: string };

const PUBLIC_CACHE = "public, max-age=31536000, immutable";

/** Step 1 for a visitor. `guestId` comes from the server-side guest session, never from the request body. */
export async function requestGuestPhotoUpload(input: PhotoUploadRequest, guestId: string) {
  if (!z.uuid().safeParse(guestId).success) throw new PhotoIntakeError("invalid", "Invalid guest.");
  // A guest can never ask for automatic approval or say where a photo came from, whatever the body says.
  const { source: _source, checklistConfirmed: _checked, ...rest } = input;
  void _source;
  void _checked;
  return createPhotoUpload({ ...rest, publishWhenReady: false }, { guestId });
}

/** Step 1 for staff. `staff` is the actor from `requireStaff()`; they must be allowed to edit the place (`canEditPlace`). */
export async function requestStaffPhotoUpload(input: PhotoUploadRequest, staff: StaffActor) {
  return createPhotoUpload(input, { staffId: staff.id }, {
    mayUpload: (place) => canEditPlace(staff, place),
    mayPublish: (destinationId) => can(staff, "photo.approve", { destinationId }),
  });
}

/** Validate, create the pending photo row, hand back a presigned PUT for the original. Not exported: callers choose a submitter above. */
async function createPhotoUpload(
  input: PhotoUploadRequest,
  submittedBy: PhotoSubmitter,
  staffRules?: { mayUpload: (place: PlaceAccess) => boolean; mayPublish: (destinationId: string) => boolean },
) {
  if (input.rightsConfirmed !== true) {
    throw new PhotoIntakeError("rights_required", "Confirm you took this photo or have permission to share it.");
  }
  const { rightsConfirmed: _rights, publishWhenReady, checklistConfirmed, ...rest } = input;
  void _rights;
  const parsed = requestSchema.safeParse(rest);
  if (!parsed.success) throw new PhotoIntakeError("invalid", z.prettifyError(parsed.error));
  const data = parsed.data;
  // Photos taken from the business's own pages: staff must have gone through the checklist (one tick per batch).
  if (needsChecklist(data.source) && checklistConfirmed !== true) {
    throw new PhotoIntakeError("checklist_required", "Tick the checklist first: it's needed for photos from the business's socials or website.");
  }

  const [place] = await db
    .select({ id: places.id, name: places.name, status: places.status, destinationId: places.destinationId, createdById: places.createdById })
    .from(places)
    .where(eq(places.id, data.placeId))
    .limit(1);
  if (!place) throw new PhotoIntakeError("place_not_found", "Place not found.");
  if (staffRules && !staffRules.mayUpload(place)) throw new PhotoIntakeError("forbidden", "You can't add photos to this place.");
  // Permission is checked here, at request time; the job checks again (as the uploader) before approving.
  if (publishWhenReady === true && !staffRules?.mayPublish(place.destinationId)) {
    throw new PhotoIntakeError("forbidden", "You can't publish photos for this destination.");
  }
  if (place.status === "rejected" || place.status === "merged") {
    throw new PhotoIntakeError("place_unavailable", "This place no longer accepts photos.");
  }

  const photoId = randomUUID();
  const storageKey = originalKey(data.placeId, photoId);
  const guestId = "guestId" in submittedBy ? submittedBy.guestId : null;
  const staffId = "staffId" in submittedBy ? submittedBy.staffId : null;

  await db.transaction(async (tx) => {
    // New photos go to the end of the place's order (reordering writes 0..n-1).
    const [{ next }] = await tx
      .select({ next: sql<number>`coalesce(max(${photos.sortOrder}), -1)::int + 1` })
      .from(photos)
      .where(eq(photos.placeId, data.placeId));
    await tx.insert(photos).values({
      id: photoId,
      placeId: data.placeId,
      sortOrder: next,
      approveOnProcess: publishWhenReady === true,
      storageKey,
      status: "pending",
      caption: data.caption ?? "",
      // Empty credit + a source: "Yohannes Cafe on Instagram", "wtggrlg", ... (staff can edit it later).
      credit: creditFor(data.credit, data.source, place.name),
      sourceUrl: data.sourceUrl ?? null,
      source: data.source ?? null,
      submittedByGuestId: guestId,
      submittedByStaffId: staffId,
      rightsConfirmedAt: new Date(),
    });
    await writeAudit(tx, {
      actor: guestId ? { type: "guest", id: guestId } : { type: "staff", id: staffId },
      action: "photo.upload_requested",
      entityType: "photo",
      entityId: photoId,
      after: {
        placeId: data.placeId,
        contentType: data.contentType,
        sizeBytes: data.sizeBytes,
        ...(data.source ? { source: data.source, checklistConfirmed: checklistConfirmed === true } : {}),
        ...(publishWhenReady === true ? { publishWhenReady: true } : {}),
      },
    });
  });

  const { url, headers } = await createUploadUrl({
    key: storageKey,
    contentType: data.contentType,
    maxBytes: MAX_UPLOAD_BYTES,
    contentLength: data.sizeBytes,
  });
  return { photoId, uploadUrl: url, headers };
}

/**
 * Step 2: the browser finished its PUT. Verify the object, then queue processing.
 * Only whoever requested the upload may confirm it; anyone else gets "not found" (no existence oracle).
 * One-shot: only a pending photo that was never confirmed or processed can be confirmed, so a confirm
 * can't swap the file behind an approved photo, and a double confirm doesn't queue it twice.
 */
export async function confirmPhotoUploaded(photoId: string, submitter: PhotoSubmitter) {
  const [photo] = await db.select().from(photos).where(eq(photos.id, photoId)).limit(1);
  const owns =
    !!photo &&
    ("guestId" in submitter
      ? photo.submittedByGuestId !== null && photo.submittedByGuestId === submitter.guestId
      : photo.submittedByStaffId !== null && photo.submittedByStaffId === submitter.staffId);
  if (!photo || !owns) throw new PhotoIntakeError("photo_not_found", "Photo not found.");
  if (photo.status !== "pending" || photo.confirmedAt || photo.processedAt) {
    throw new PhotoIntakeError("already_confirmed", "This photo was already sent.");
  }
  const head = await headObject(photo.storageKey);
  if (!head) throw new PhotoIntakeError("upload_missing", "The file was not uploaded.");
  if (head.size <= 0 || head.size > MAX_UPLOAD_BYTES || !head.contentType || !isAllowedImageType(head.contentType)) {
    await deleteObject(photo.storageKey);
    throw new PhotoIntakeError("upload_invalid", "The uploaded file is too large or not a supported image.");
  }
  // Claim the confirmation atomically: of two concurrent confirms, only one gets the row.
  const [claimed] = await db
    .update(photos)
    .set({ confirmedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(photos.id, photoId), eq(photos.status, "pending"), isNull(photos.confirmedAt), isNull(photos.processedAt)))
    .returning({ id: photos.id });
  if (!claimed) throw new PhotoIntakeError("already_confirmed", "This photo was already sent.");
  try {
    await enqueuePhotoProcessing(photoId);
  } catch (err) {
    // Not queued: let the uploader confirm again.
    await db.update(photos).set({ confirmedAt: null }).where(eq(photos.id, photoId));
    throw err;
  }
}

/** The same variants under the given key scheme (widths and sizes unchanged). */
const rekey = (variants: PhotoVariant[], placeId: string, photoId: string, keyFor: typeof variantKey): PhotoVariant[] =>
  variants.map((v) => ({ ...v, key: keyFor(placeId, photoId, v.width) }));

/** Copy variants into the public prefix (what CloudFront serves) and return them keyed there. Already-public ones are left alone. */
async function publishVariants(variants: PhotoVariant[], placeId: string, photoId: string): Promise<PhotoVariant[]> {
  const published = rekey(variants, placeId, photoId, variantKey);
  for (const [i, v] of variants.entries()) {
    if (v.key !== published[i].key) await copyObject(v.key, published[i].key, "image/webp", PUBLIC_CACHE);
  }
  return published;
}

/** Best-effort removal after commit: a leftover object must not fail a decision that is already saved. */
async function removeObjects(keys: Iterable<string>, photoId: string) {
  for (const key of new Set(keys)) {
    await deleteObject(key).catch((err: unknown) =>
      console.error("[photos] failed to delete object of photo:", photoId, err instanceof Error ? err.name : "error"),
    );
  }
}

/**
 * Step 3 (job body): original -> metadata-free WebP variants under the private processed/ prefix.
 * Never changes status; nothing becomes public until a moderator approves (see setPhotoStatus).
 *
 * The slow work (decode, encode, upload of private copies) happens without a lock. The final write
 * re-reads the row FOR UPDATE and decides from the status *at that moment*: an approved photo is
 * published (copied to public/) under the lock, anything else keeps private keys, and a photo
 * rejected meanwhile gets nothing written and its fresh private copies removed.
 */
export async function processPhoto(photoId: string) {
  const [photo] = await db.select().from(photos).where(eq(photos.id, photoId)).limit(1);
  if (!photo) return; // deleted since it was queued
  // Rejected while the job waited: don't regenerate its variants.
  if (photo.status === "rejected") return;
  const original = await getObject(photo.storageKey);
  const processed = await processImage(original);
  // Overwrite the private original with a metadata-free copy: uploads can carry GPS in EXIF.
  const cleaned = await cleanOriginal(original);
  await putObject(photo.storageKey, cleaned.buffer, cleaned.contentType);

  const privateVariants: PhotoVariant[] = [];
  for (const v of processed.variants) {
    const key = processedVariantKey(photo.placeId, photo.id, v.width);
    await putObject(key, v.buffer, "image/webp");
    privateVariants.push({ width: v.width, height: v.height, key });
  }

  const outcome = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(photos).where(eq(photos.id, photoId)).for("update").limit(1);
    if (!current) return "gone" as const;
    if (current.status === "rejected") return "rejected" as const;
    // Re-processing an already approved photo must keep it served; publish while the row is locked.
    const variants = current.status === "approved" ? await publishVariants(privateVariants, current.placeId, current.id) : privateVariants;
    await tx
      .update(photos)
      .set({
        variants,
        width: processed.width,
        height: processed.height,
        blurhash: processed.placeholder,
        processedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(photos.id, photoId));
    return current.status === "approved" ? ("republished" as const) : ("written" as const);
  });
  // Decided against it while we worked: don't leave the copies we just wrote.
  // Same public keys, new bytes: the cached copies are stale.
  if (outcome === "republished") await invalidatePhotoCache(photo.placeId, photoId);
  if (outcome !== "written" && outcome !== "republished") await removeObjects(privateVariants.map((v) => v.key), photoId);
  if (outcome === "written" && photo.approveOnProcess) await publishWhenReady(photoId);
}

/**
 * "Publish when ready": the uploader asked (with photo.approve, checked at request time) for this photo to be
 * approved as soon as it is processed. The job acts as that staff member, loaded fresh, and goes through
 * setPhotoStatus, which checks photo.approve again and does the publishing, variants and audit. It is a
 * one-shot: the flag is cleared by the approval, or here when it can't be honoured (the photo was decided
 * meanwhile, the uploader lost the permission or no longer exists), so it never fires on a later re-process.
 * A transient failure throws so pg-boss retries the job.
 */
async function publishWhenReady(photoId: string) {
  const [photo] = await db.select().from(photos).where(eq(photos.id, photoId)).limit(1);
  if (!photo?.approveOnProcess) return;
  const clearFlag = () => db.update(photos).set({ approveOnProcess: false }).where(eq(photos.id, photoId));
  const actor = photo.status === "pending" && photo.submittedByStaffId ? await loadStaffActor(photo.submittedByStaffId) : null;
  if (!actor) return clearFlag();
  try {
    await setPhotoStatus(photoId, "approved", actor);
  } catch (err) {
    if (err instanceof PhotoIntakeError && (err.code === "forbidden" || err.code === "photo_not_found")) return clearFlag();
    throw err;
  }
  // The first published photo of a place without a main photo becomes it.
  await setCoverIfNone(photo.placeId, photoId, actor).catch((err: unknown) =>
    console.error("[photos] could not set the first photo as main:", photoId, err instanceof Error ? err.name : "error"),
  );
}

/** Slug of the destination a place belongs to, for cache revalidation. */
async function destinationSlugOf(placeId: string): Promise<string[]> {
  const rows = await db
    .select({ slug: destinations.slug })
    .from(places)
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .where(eq(places.id, placeId));
  return rows.map((r) => r.slug);
}

/**
 * Approval / rejection by staff; the actor must hold "photo.approve" for the photo's destination.
 * Leaving "approved" also drops cover status.
 * - Approving needs processed variants: they are copied from the private processed/ prefix to public/
 *   and the photo then points at the public keys. The copies happen while the row is locked, so a
 *   concurrent decision cannot publish and reject at once.
 * - Back to pending unpublishes (public copies deleted, variants point at the private ones again).
 * - Leaving "approved" also invalidates the CloudFront cache for the photo's public prefix (best-effort, after commit).
 * - Rejecting deletes every processed copy and clears the variants, so a rejected image stops being
 *   served; the original is kept for audit and appeals.
 */
export async function setPhotoStatus(photoId: string, status: "pending" | "approved" | "rejected", actor: StaffActor) {
  const result = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(photos).where(eq(photos.id, photoId)).for("update").limit(1);
    if (!before) throw new PhotoIntakeError("photo_not_found", "Photo not found.");
    const [place] = await tx.select({ destinationId: places.destinationId }).from(places).where(eq(places.id, before.placeId)).limit(1);
    if (!can(actor, "photo.approve", { destinationId: place?.destinationId })) {
      throw new PhotoIntakeError("forbidden", "You can't moderate photos for this destination.");
    }
    if (before.status === status) return null;
    if (status === "approved" && (!before.processedAt || before.variants.length === 0)) {
      throw new PhotoIntakeError("not_processed", "This photo is still being processed and can't be approved yet.");
    }

    let variants = before.variants;
    let removeKeys: string[] = [];
    if (status === "approved") {
      variants = await publishVariants(before.variants, before.placeId, photoId);
    } else if (before.status === "approved") {
      // Unpublish. Make sure the private copy exists (older photos only had public ones), then drop the public one.
      variants = rekey(before.variants, before.placeId, photoId, processedVariantKey);
      for (const [i, v] of before.variants.entries()) {
        if (v.key !== variants[i].key) await copyObject(v.key, variants[i].key, "image/webp");
      }
      removeKeys = before.variants.filter((v, i) => v.key !== variants[i].key).map((v) => v.key);
    }
    if (status === "rejected") {
      removeKeys = [...before.variants.map((v) => v.key), ...rekey(before.variants, before.placeId, photoId, processedVariantKey).map((v) => v.key)];
      variants = [];
    }

    await tx
      .update(photos)
      .set({
        status,
        variants,
        approveOnProcess: false, // any decision settles a pending "publish when ready"
        ...(status !== "approved" ? { isCover: false } : {}),
        ...(status === "rejected" ? { processedAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(photos.id, photoId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "photo.status",
      entityType: "photo",
      entityId: photoId,
      before: { status: before.status, isCover: before.isCover },
      after: { status },
    });
    return { placeId: before.placeId, removeKeys, wasPublic: before.status === "approved" };
  });
  if (!result) return;

  // After commit: storage and the cache are not part of the transaction.
  await removeObjects(result.removeKeys, photoId);
  // It was public and no longer is: drop the cached copies too (best-effort, never throws).
  if (result.wasPublic) await invalidatePhotoCache(result.placeId, photoId);
  revalidatePublicData(await destinationSlugOf(result.placeId));
  await enqueueSeoRefresh({ placeIds: [result.placeId] });
}

/** Exactly one cover per place; only approved photos qualify. The actor must hold "photo.approve" for the place's destination. */
export async function setCoverPhoto(placeId: string, photoId: string, actor: StaffActor) {
  await db.transaction(async (tx) => {
    // Serialise concurrent cover changes for this place.
    const [place] = await tx
      .select({ id: places.id, destinationId: places.destinationId })
      .from(places)
      .where(eq(places.id, placeId))
      .for("update");
    if (!place) throw new PhotoIntakeError("place_not_found", "Place not found.");
    if (!can(actor, "photo.approve", { destinationId: place.destinationId })) {
      throw new PhotoIntakeError("forbidden", "You can't moderate photos for this destination.");
    }
    const [photo] = await tx
      .select()
      .from(photos)
      .where(and(eq(photos.id, photoId), eq(photos.placeId, placeId)))
      .limit(1);
    if (!photo) throw new PhotoIntakeError("photo_not_found", "Photo not found for this place.");
    if (photo.status !== "approved") throw new PhotoIntakeError("not_approved", "Approve this photo first: only an approved photo can be the main photo.");
    await tx
      .update(photos)
      .set({ isCover: false, updatedAt: new Date() })
      .where(and(eq(photos.placeId, placeId), eq(photos.isCover, true), ne(photos.id, photoId)));
    await tx.update(photos).set({ isCover: true, updatedAt: new Date() }).where(eq(photos.id, photoId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "photo.set_cover",
      entityType: "photo",
      entityId: photoId,
      before: { wasCover: photo.isCover },
      after: { placeId },
    });
  });
  revalidatePublicData(await destinationSlugOf(placeId));
  await enqueueSeoRefresh({ placeIds: [placeId] });
}

/**
 * Make `photoId` the main photo only if the place has none yet. Returns whether it did. Same rules as
 * setCoverPhoto (place row locked, photo.approve for the destination, approved photos only), but an existing
 * main photo is never replaced. Used for the first published photo of a batch.
 */
export async function setCoverIfNone(placeId: string, photoId: string, actor: StaffActor): Promise<boolean> {
  const done = await db.transaction(async (tx) => {
    const [place] = await tx
      .select({ id: places.id, destinationId: places.destinationId })
      .from(places)
      .where(eq(places.id, placeId))
      .for("update");
    if (!place) throw new PhotoIntakeError("place_not_found", "Place not found.");
    if (!can(actor, "photo.approve", { destinationId: place.destinationId })) {
      throw new PhotoIntakeError("forbidden", "You can't moderate photos for this destination.");
    }
    const [existing] = await tx
      .select({ id: photos.id })
      .from(photos)
      .where(and(eq(photos.placeId, placeId), eq(photos.isCover, true)))
      .limit(1);
    if (existing) return false;
    const [photo] = await tx
      .select({ id: photos.id, status: photos.status })
      .from(photos)
      .where(and(eq(photos.id, photoId), eq(photos.placeId, placeId)))
      .limit(1);
    if (!photo || photo.status !== "approved") return false;
    await tx.update(photos).set({ isCover: true, updatedAt: new Date() }).where(eq(photos.id, photoId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "photo.set_cover",
      entityType: "photo",
      entityId: photoId,
      before: { wasCover: false },
      after: { placeId, automatic: true },
    });
    return true;
  });
  if (done) {
    revalidatePublicData(await destinationSlugOf(placeId));
    await enqueueSeoRefresh({ placeIds: [placeId] });
  }
  return done;
}
