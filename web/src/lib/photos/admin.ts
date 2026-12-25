import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { destinations, photos, places, user, type PhotoVariant } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { revalidatePublicData } from "@/lib/data";
import { enqueuePhotoProcessing } from "@/lib/jobs";
import { can, canAnywhere, type StaffActor } from "@/lib/permissions";
import { createDownloadUrl } from "@/lib/storage";
import { PhotoIntakeError } from "./intake";
import { pickVariant, publicPhotoUrl } from "./url";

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
  return createDownloadUrl(key, 600).catch(() => null);
}

type RawRow = {
  id: string; placeId: string; placeName: string; placeSlug: string; destinationId: string; destinationSlug: string;
  status: StaffPhotoRow["status"]; isCover: boolean; processedAt: Date | null; variants: PhotoVariant[]; storageKey: string;
  caption: string; credit: string; sourceUrl: string | null; guestId: string | null; staffId: string | null; staffName: string | null;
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

/** Every photo of one place, newest first. The caller has already checked the staff member may see this place. */
export async function listPlacePhotos(placeId: string): Promise<StaffPhotoRow[]> {
  const rows = await db
    .select(select)
    .from(photos)
    .innerJoin(places, eq(photos.placeId, places.id))
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .leftJoin(user, eq(photos.submittedByStaffId, user.id))
    .where(eq(photos.placeId, placeId))
    .orderBy(desc(photos.isCover), desc(photos.createdAt));
  return toRows(rows);
}

/** Pending photos in the destinations this staff member may moderate, oldest first. */
export async function listPendingPhotos(staff: StaffActor, limit = 100): Promise<StaffPhotoRow[]> {
  if (!canAnywhere(staff, "photo.approve")) return [];
  const scoped = staff.role !== "admin" && staff.scopedDestinationIds.length > 0;
  const rows = await db
    .select(select)
    .from(photos)
    .innerJoin(places, eq(photos.placeId, places.id))
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .leftJoin(user, eq(photos.submittedByStaffId, user.id))
    .where(and(eq(photos.status, "pending"), scoped ? inArray(places.destinationId, [...staff.scopedDestinationIds]) : undefined))
    .orderBy(asc(photos.createdAt))
    .limit(limit);
  return toRows(rows).then((all) => all.filter((r) => can(staff, "photo.approve", { destinationId: r.destinationId })));
}

const detailsSchema = z.strictObject({
  caption: z.string().trim().max(300),
  credit: z.string().trim().max(200),
  sourceUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2000)]),
});
export type PhotoDetails = z.input<typeof detailsSchema>;

async function loadPhotoWithPlace(photoId: string) {
  const [row] = await db
    .select({ photo: photos, destinationId: places.destinationId, destinationSlug: destinations.slug })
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

/** Edit caption, credit and source link. Needs place.edit or photo.approve for the photo's destination. */
export async function updatePhotoDetails(photoId: string, input: PhotoDetails, actor: StaffActor) {
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) throw new PhotoIntakeError("invalid", z.prettifyError(parsed.error));
  const { photo, destinationId, destinationSlug } = await loadPhotoWithPlace(photoId);
  if (!can(actor, "place.edit", { destinationId }) && !can(actor, "photo.approve", { destinationId })) {
    throw new PhotoIntakeError("forbidden", "You can't edit photos for this destination.");
  }
  const next = { caption: parsed.data.caption, credit: parsed.data.credit, sourceUrl: parsed.data.sourceUrl || null };
  await db.transaction(async (tx) => {
    await tx.update(photos).set({ ...next, updatedAt: new Date() }).where(eq(photos.id, photoId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "photo.update_details",
      entityType: "photo",
      entityId: photoId,
      before: { caption: photo.caption, credit: photo.credit, sourceUrl: photo.sourceUrl },
      after: next,
    });
  });
  revalidatePublicData([destinationSlug]);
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
