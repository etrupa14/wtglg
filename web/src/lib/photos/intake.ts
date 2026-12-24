import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { destinations, photos, places, type PhotoVariant } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { revalidatePublicData } from "@/lib/data";
import { processImage } from "@/lib/images";
import { enqueuePhotoProcessing } from "@/lib/jobs";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_UPLOAD_BYTES,
  createUploadUrl,
  deleteObject,
  getObject,
  headObject,
  isAllowedImageType,
  originalKey,
  putObject,
  variantKey,
} from "@/lib/storage";

export class PhotoIntakeError extends Error {
  constructor(
    readonly code: "rights_required" | "invalid" | "place_not_found" | "photo_not_found" | "upload_missing" | "upload_invalid" | "not_approved" | "not_processed" | "place_unavailable",
    message: string,
  ) {
    super(message);
    this.name = "PhotoIntakeError";
  }
}

const requestSchema = z.object({
  placeId: z.uuid(),
  contentType: z.enum(ALLOWED_IMAGE_TYPES),
  sizeBytes: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  caption: z.string().trim().max(300).optional(),
  credit: z.string().trim().max(200).optional(),
  sourceUrl: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  submittedBy: z.union([z.object({ guestId: z.uuid() }), z.object({ staffId: z.string().min(1) })]),
});

export type PhotoUploadRequest = Omit<z.input<typeof requestSchema>, "contentType"> & {
  contentType: string;
  /** Must be literally `true`: the "I took this photo, or have the owner's permission" checkbox. */
  rightsConfirmed: boolean;
};

export type PhotoActor = { staffId: string };

const PUBLIC_CACHE = "public, max-age=31536000, immutable";

/** Step 1: validate, create the pending photo row, hand back a presigned PUT for the original. */
export async function requestPhotoUpload(input: PhotoUploadRequest) {
  if (input.rightsConfirmed !== true) {
    throw new PhotoIntakeError("rights_required", "Confirm you took this photo or have permission to share it.");
  }
  const { rightsConfirmed: _rights, ...rest } = input;
  void _rights;
  const parsed = requestSchema.safeParse(rest);
  if (!parsed.success) throw new PhotoIntakeError("invalid", z.prettifyError(parsed.error));
  const data = parsed.data;

  const [place] = await db.select({ id: places.id, status: places.status }).from(places).where(eq(places.id, data.placeId)).limit(1);
  if (!place) throw new PhotoIntakeError("place_not_found", "Place not found.");
  if (place.status === "rejected" || place.status === "merged") {
    throw new PhotoIntakeError("place_unavailable", "This place no longer accepts photos.");
  }

  const photoId = randomUUID();
  const storageKey = originalKey(data.placeId, photoId);
  const guestId = "guestId" in data.submittedBy ? data.submittedBy.guestId : null;
  const staffId = "staffId" in data.submittedBy ? data.submittedBy.staffId : null;

  await db.transaction(async (tx) => {
    await tx.insert(photos).values({
      id: photoId,
      placeId: data.placeId,
      storageKey,
      status: "pending",
      caption: data.caption ?? "",
      credit: data.credit ?? "",
      sourceUrl: data.sourceUrl ?? null,
      submittedByGuestId: guestId,
      submittedByStaffId: staffId,
      rightsConfirmedAt: new Date(),
    });
    await writeAudit(tx, {
      actor: guestId ? { type: "guest", id: guestId } : { type: "staff", id: staffId },
      action: "photo.upload_requested",
      entityType: "photo",
      entityId: photoId,
      after: { placeId: data.placeId, contentType: data.contentType, sizeBytes: data.sizeBytes },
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

/** Step 2: the browser finished its PUT. Verify the object, then queue processing. */
export async function confirmPhotoUploaded(photoId: string) {
  const [photo] = await db.select().from(photos).where(eq(photos.id, photoId)).limit(1);
  if (!photo) throw new PhotoIntakeError("photo_not_found", "Photo not found.");
  const head = await headObject(photo.storageKey);
  if (!head) throw new PhotoIntakeError("upload_missing", "The file was not uploaded.");
  if (head.size <= 0 || head.size > MAX_UPLOAD_BYTES || !head.contentType || !isAllowedImageType(head.contentType)) {
    await deleteObject(photo.storageKey);
    throw new PhotoIntakeError("upload_invalid", "The uploaded file is too large or not a supported image.");
  }
  await enqueuePhotoProcessing(photoId);
}

/** Step 3 (job body): original -> metadata-free WebP variants under public/. Never touches status. */
export async function processPhoto(photoId: string) {
  const [photo] = await db.select().from(photos).where(eq(photos.id, photoId)).limit(1);
  if (!photo) return; // deleted since it was queued
  // Rejected while the job waited: don't republish its public variants.
  if (photo.status === "rejected") return;
  const original = await getObject(photo.storageKey);
  const processed = await processImage(original);

  const variants: PhotoVariant[] = [];
  for (const v of processed.variants) {
    const key = variantKey(photo.placeId, photo.id, v.width);
    await putObject(key, v.buffer, "image/webp", PUBLIC_CACHE);
    variants.push({ width: v.width, height: v.height, key });
  }

  await db
    .update(photos)
    .set({
      variants,
      width: processed.width,
      height: processed.height,
      blurhash: processed.placeholder,
      processedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(photos.id, photo.id));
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
 * Approval / rejection by staff. Leaving "approved" also drops cover status.
 * Only processed photos (with public variants) can be approved. Rejecting deletes the public variants
 * and clears them, so a rejected image stops being served; the original is kept for audit and appeals.
 */
export async function setPhotoStatus(photoId: string, status: "pending" | "approved" | "rejected", actor: PhotoActor) {
  const result = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(photos).where(eq(photos.id, photoId)).for("update").limit(1);
    if (!before) throw new PhotoIntakeError("photo_not_found", "Photo not found.");
    if (before.status === status) return null;
    if (status === "approved" && (!before.processedAt || before.variants.length === 0)) {
      throw new PhotoIntakeError("not_processed", "This photo is still being processed and can't be approved yet.");
    }
    await tx
      .update(photos)
      .set({
        status,
        ...(status !== "approved" ? { isCover: false } : {}),
        ...(status === "rejected" ? { variants: [], processedAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(photos.id, photoId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.staffId },
      action: "photo.status",
      entityType: "photo",
      entityId: photoId,
      before: { status: before.status, isCover: before.isCover },
      after: { status },
    });
    return { placeId: before.placeId, removedVariants: status === "rejected" ? before.variants : [] };
  });
  if (!result) return;

  // After commit: storage and the cache are not part of the transaction.
  for (const v of result.removedVariants) {
    await deleteObject(v.key).catch((err: unknown) =>
      console.error("[photos] failed to delete variant of rejected photo:", photoId, err instanceof Error ? err.message : err),
    );
  }
  revalidatePublicData(await destinationSlugOf(result.placeId));
}

/** Exactly one cover per place; only approved photos qualify. */
export async function setCoverPhoto(placeId: string, photoId: string, actor: PhotoActor) {
  await db.transaction(async (tx) => {
    // Serialise concurrent cover changes for this place.
    await tx.select({ id: places.id }).from(places).where(eq(places.id, placeId)).for("update");
    const [photo] = await tx
      .select()
      .from(photos)
      .where(and(eq(photos.id, photoId), eq(photos.placeId, placeId)))
      .limit(1);
    if (!photo) throw new PhotoIntakeError("photo_not_found", "Photo not found for this place.");
    if (photo.status !== "approved") throw new PhotoIntakeError("not_approved", "Only approved photos can be the cover.");
    await tx
      .update(photos)
      .set({ isCover: false, updatedAt: new Date() })
      .where(and(eq(photos.placeId, placeId), eq(photos.isCover, true), ne(photos.id, photoId)));
    await tx.update(photos).set({ isCover: true, updatedAt: new Date() }).where(eq(photos.id, photoId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.staffId },
      action: "photo.set_cover",
      entityType: "photo",
      entityId: photoId,
      before: { wasCover: photo.isCover },
      after: { placeId },
    });
  });
  revalidatePublicData(await destinationSlugOf(placeId));
}
