import "server-only";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { destinations, photos, places, user, type PhotoVariant } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { revalidatePublicData } from "@/lib/data";
import { enqueueSeoRefresh } from "@/lib/seo/queue";
import { enqueuePhotoProcessing } from "@/lib/jobs";
import { can, canAnywhere, canEditPlace, type PlaceAccess, type StaffActor } from "@/lib/permissions";
import { createDownloadUrl, headObject, isAllowedImageType } from "@/lib/storage";
import { PhotoIntakeError } from "./intake";
import { PHOTO_SOURCES, autoCredit, creditFor, needsChecklist, type PhotoSource } from "./source";
import { photoSrc, pickVariant, publicPhotoUrl } from "./url";

/** Staff-side photo reads and small edits. Moderation decisions themselves live in `intake.ts`. */

export type StaffPhotoRow = {
  id: string;
  placeId: string;
  placeName: string;
  placeSlug: string;
  destinationId: string;
  destinationSlug: string;
  status: "pending" | "approved" | "rejected";
  isCover: boolean;
  processed: boolean;
  caption: string;
  credit: string;
  sourceUrl: string | null;
  /** Where staff say it came from; null for community and older uploads. */
  source: PhotoSource | null;
  submitter: { kind: "guest" | "staff" | "unknown"; label: string };
  rightsConfirmedAt: Date;
  createdAt: Date;
  /** Short-lived, ready to put in an <img>; null when nothing can be shown. */
  previewUrl: string | null;
};

const select = {
  id: photos.id,
  placeId: photos.placeId,
  placeName: places.name,
  placeSlug: places.slug,
  destinationId: places.destinationId,
  destinationSlug: destinations.slug,
  status: photos.status,
  isCover: photos.isCover,
  processedAt: photos.processedAt,
  variants: photos.variants,
  storageKey: photos.storageKey,
  caption: photos.caption,
  credit: photos.credit,
  sourceUrl: photos.sourceUrl,
  source: photos.source,
  guestId: photos.submittedByGuestId,
  staffId: photos.submittedByStaffId,
  staffName: user.name,
  rightsConfirmedAt: photos.rightsConfirmedAt,
  createdAt: photos.createdAt,
};

/** Public keys and absolute URLs are shown directly; private ones (processed/, originals/) get a presigned GET. */
export async function previewUrlFor(photo: { variants: PhotoVariant[]; storageKey: string }, width = 960): Promise<string | null> {
  const key = pickVariant(photo.variants, width)?.key ?? photo.storageKey;
  if (/^https?:\/\//.test(key) || key.startsWith("public/")) return publicPhotoUrl(key);
  // Variants are WebP we wrote ourselves. An original keeps whatever type it was uploaded with: serve it
  // as that image type, or as a download when it isn't one we accept.
  if (key.startsWith("processed/")) return createDownloadUrl(key, 600).catch(() => null);
  return headObject(key)
    .then((head) => createDownloadUrl(key, 600, head?.contentType && isAllowedImageType(head.contentType) ? head.contentType : null))
    .catch(() => null);
}

type RawRow = {
  id: string; placeId: string; placeName: string; placeSlug: string; destinationId: string; destinationSlug: string;
  status: StaffPhotoRow["status"]; isCover: boolean; processedAt: Date | null; variants: PhotoVariant[]; storageKey: string;
  caption: string; credit: string; sourceUrl: string | null; source: PhotoSource | null; guestId: string | null; staffId: string | null; staffName: string | null;
  rightsConfirmedAt: Date; createdAt: Date;
};

async function toRows(typed: RawRow[]): Promise<StaffPhotoRow[]> {
  return Promise.all(
    typed.map(async (r) => ({
      id: r.id,
      placeId: r.placeId,
      placeName: r.placeName,
      placeSlug: r.placeSlug,
      destinationId: r.destinationId,
      destinationSlug: r.destinationSlug,
      status: r.status,
      isCover: r.isCover,
      processed: r.processedAt !== null && r.variants.length > 0,
      caption: r.caption,
      credit: r.credit,
      sourceUrl: r.sourceUrl,
      source: r.source,
      submitter: r.staffId
        ? { kind: "staff" as const, label: r.staffName ?? "Staff" }
        : r.guestId
          ? { kind: "guest" as const, label: `Guest ${r.guestId.slice(0, 8)}` }
          : { kind: "unknown" as const, label: "Unknown" },
      rightsConfirmedAt: r.rightsConfirmedAt,
      createdAt: r.createdAt,
      previewUrl: await previewUrlFor({ variants: r.variants, storageKey: r.storageKey }),
    })),
  );
}

/** Every photo of one place in the order visitors see them (main photo, then the saved order, then oldest first), approved or not. The caller has already checked the staff member may see this place. */
export async function listPlacePhotos(placeId: string): Promise<StaffPhotoRow[]> {
  const rows = await db
    .select(select)
    .from(photos)
    .innerJoin(places, eq(photos.placeId, places.id))
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .leftJoin(user, eq(photos.submittedByStaffId, user.id))
    .where(eq(photos.placeId, placeId))
    .orderBy(desc(photos.isCover), asc(photos.sortOrder), asc(photos.createdAt));
  return toRows(rows);
}

/** The approved main photo of a place as a small public thumbnail, or null when it has none. */
export async function getMainPhoto(placeId: string): Promise<{ id: string; src: string; caption: string } | null> {
  const [row] = await db
    .select({ id: photos.id, caption: photos.caption, variants: photos.variants, storageKey: photos.storageKey })
    .from(photos)
    .where(and(eq(photos.placeId, placeId), eq(photos.status, "approved"), eq(photos.isCover, true)))
    .limit(1);
  return row ? { id: row.id, src: photoSrc(row, 480), caption: row.caption } : null;
}

export type UploadProgress = { id: string; status: "pending" | "approved" | "rejected"; processed: boolean };

/** Where freshly uploaded photos are in processing, for the batch uploader's progress rows. Only this place's photos, at most 50. */
export async function uploadProgress(placeId: string, rawIds: unknown): Promise<UploadProgress[]> {
  const ids = z.array(z.uuid()).max(50).safeParse(rawIds);
  if (!ids.success || ids.data.length === 0) return [];
  const rows = await db
    .select({ id: photos.id, status: photos.status, processedAt: photos.processedAt, variants: photos.variants })
    .from(photos)
    .where(and(eq(photos.placeId, placeId), inArray(photos.id, ids.data)));
  return rows.map((r) => ({ id: r.id, status: r.status, processed: r.processedAt !== null && r.variants.length > 0 }));
}

/** Pending photos in the destinations this staff member may moderate, oldest first. Uploads that were never confirmed have no file and are left out. */
export async function listPendingPhotos(staff: StaffActor, limit = 100): Promise<StaffPhotoRow[]> {
  if (!canAnywhere(staff, "photo.approve")) return [];
  const scoped = staff.role !== "admin" && staff.scopedDestinationIds.length > 0;
  const rows = await db
    .select(select)
    .from(photos)
    .innerJoin(places, eq(photos.placeId, places.id))
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .leftJoin(user, eq(photos.submittedByStaffId, user.id))
    .where(and(eq(photos.status, "pending"), isNotNull(photos.confirmedAt), scoped ? inArray(places.destinationId, [...staff.scopedDestinationIds]) : undefined))
    .orderBy(asc(photos.createdAt))
    .limit(limit);
  return toRows(rows).then((all) => all.filter((r) => can(staff, "photo.approve", { destinationId: r.destinationId })));
}

const detailsSchema = z.strictObject({
  caption: z.string().trim().max(300),
  credit: z.string().trim().max(200),
  sourceUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2000)]),
  /** Absent = keep it; "" = not set. */
  source: z.union([z.literal(""), z.enum(PHOTO_SOURCES)]).optional(),
  /** "I checked this": needed when the source changes to a social or website one. */
  checklistConfirmed: z.boolean().optional(),
});
export type PhotoDetails = z.input<typeof detailsSchema>;

async function loadPhotoWithPlace(photoId: string) {
  const [row] = await db
    .select({ photo: photos, placeName: places.name, destinationId: places.destinationId, placeStatus: places.status, placeCreatedById: places.createdById, destinationSlug: destinations.slug })
    .from(photos)
    .innerJoin(places, eq(photos.placeId, places.id))
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .where(eq(photos.id, photoId))
    .limit(1);
  if (!row) throw new PhotoIntakeError("photo_not_found", "Photo not found.");
  return row;
}

/** Destination of a photo's place, for permission checks before acting on it; null when the photo doesn't exist. */
export async function destinationIdOfPhoto(photoId: string): Promise<string | null> {
  if (!z.uuid().safeParse(photoId).success) return null;
  const [row] = await db
    .select({ destinationId: places.destinationId })
    .from(photos)
    .innerJoin(places, eq(photos.placeId, places.id))
    .where(eq(photos.id, photoId))
    .limit(1);
  return row?.destinationId ?? null;
}

/** What permission checks need to know about a place; null when it doesn't exist. */
export async function placeAccess(placeId: string): Promise<PlaceAccess | null> {
  const [row] = await db.select({ destinationId: places.destinationId, status: places.status, createdById: places.createdById }).from(places).where(eq(places.id, placeId)).limit(1);
  return row ?? null;
}

/**
 * Edit caption, credit, source link and where the photo came from. Needs place.edit or photo.approve for the photo's
 * destination, or that it is a collaborator's own photo still waiting on their own draft. Switching to a social or website source needs the checklist tick (`checklist_required`). An empty
 * credit, or the old automatic credit after a source change, becomes the new source's automatic credit
 * ("Yohannes Cafe on Instagram"). A source change is audited on its own (`photo.update_source`) and, like every edit,
 * queues the SEO refresh (the photo rule depends on it).
 */
export async function updatePhotoDetails(photoId: string, input: PhotoDetails, actor: StaffActor) {
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) throw new PhotoIntakeError("invalid", z.prettifyError(parsed.error));
  const { photo, placeName, destinationId, destinationSlug, placeStatus, placeCreatedById } = await loadPhotoWithPlace(photoId);
  // A collaborator: their own waiting photo, on their own waiting place.
  const ownWaiting = photo.status === "pending" && photo.submittedByStaffId === actor.id && canEditPlace(actor, { destinationId, status: placeStatus, createdById: placeCreatedById });
  if (!can(actor, "place.edit", { destinationId }) && !can(actor, "photo.approve", { destinationId }) && !ownWaiting) {
    throw new PhotoIntakeError("forbidden", "You can't edit photos for this destination.");
  }
  const { caption, credit, sourceUrl, source: rawSource, checklistConfirmed } = parsed.data;
  const source: PhotoSource | null = rawSource === undefined ? photo.source : rawSource || null;
  const sourceChanged = source !== photo.source;
  if (sourceChanged && needsChecklist(source) && checklistConfirmed !== true) {
    throw new PhotoIntakeError("checklist_required", "Tick the checklist first: it's needed for photos from the business's socials or website.");
  }
  // The automatic credit follows the source; a credit staff wrote themselves is kept.
  const wasAuto = !!photo.source && credit.trim() === autoCredit(photo.source, placeName);
  const nextCredit = sourceChanged && wasAuto ? creditFor("", source, placeName) : creditFor(credit, source, placeName);
  const next = { caption, credit: nextCredit, sourceUrl: sourceUrl || null, source };
  await db.transaction(async (tx) => {
    await tx.update(photos).set({ ...next, updatedAt: new Date() }).where(eq(photos.id, photoId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "photo.update_details",
      entityType: "photo",
      entityId: photoId,
      before: { caption: photo.caption, credit: photo.credit, sourceUrl: photo.sourceUrl, source: photo.source },
      after: next,
    });
    if (sourceChanged) {
      await writeAudit(tx, {
        actor: { type: "staff", id: actor.id },
        action: "photo.update_source",
        entityType: "photo",
        entityId: photoId,
        before: { source: photo.source },
        after: { source, ...(needsChecklist(source) ? { checklistConfirmed: true } : {}) },
      });
    }
  });
  revalidatePublicData([destinationSlug]);
  await enqueueSeoRefresh({ placeIds: [photo.placeId] });
}

/** Queue processing again (e.g. after a failure). Needs photo.approve for the photo's destination. */
export async function reprocessPhoto(photoId: string, actor: StaffActor) {
  const { photo, destinationId } = await loadPhotoWithPlace(photoId);
  if (!can(actor, "photo.approve", { destinationId })) throw new PhotoIntakeError("forbidden", "You can't moderate photos for this destination.");
  if (photo.status === "rejected") throw new PhotoIntakeError("invalid", "A rejected photo can't be processed again; move it back to pending first.");
  await db.transaction(async (tx) => {
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "photo.reprocess",
      entityType: "photo",
      entityId: photoId,
    });
  });
  await enqueuePhotoProcessing(photoId);
}
