import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { destinations, photos, places } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { revalidatePublicData } from "@/lib/data";
import { enqueueSeoRefresh } from "@/lib/seo/queue";
import { can, type StaffActor } from "@/lib/permissions";
import { PhotoIntakeError, setCoverIfNone, setPhotoStatus } from "./intake";

/** Batch operations on the photos of one place. Single-photo rules live in `intake.ts`; these call them one by one. */

export const MAX_BATCH = 50;

export type BatchItemResult = { id: string; ok: true } | { id: string; ok: false; code: PhotoIntakeError["code"]; message: string };
export type BatchStatusResult = {
  results: BatchItemResult[];
  /** The photo that became the main photo because the place had none, when that happened. */
  mainPhotoId: string | null;
};

const idsSchema = z.array(z.uuid()).min(1, "Choose at least one photo.").max(MAX_BATCH, `Choose up to ${MAX_BATCH} photos at a time.`);

function parseIds(raw: unknown): string[] {
  const parsed = idsSchema.safeParse(raw);
  if (!parsed.success) throw new PhotoIntakeError("invalid", parsed.error.issues[0]?.message ?? "Choose up to 50 photos.");
  return [...new Set(parsed.data)];
}

/** The place and its destination, or the same errors the single-photo functions give. Moderating needs photo.approve for that destination. */
async function placeForModeration(placeId: string, actor: StaffActor) {
  if (!z.uuid().safeParse(placeId).success) throw new PhotoIntakeError("place_not_found", "Place not found.");
  const [place] = await db
    .select({ id: places.id, destinationId: places.destinationId, destinationSlug: destinations.slug })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .where(eq(places.id, placeId))
    .limit(1);
  if (!place) throw new PhotoIntakeError("place_not_found", "Place not found.");
  if (!can(actor, "photo.approve", { destinationId: place.destinationId })) {
    throw new PhotoIntakeError("forbidden", "You can't moderate photos for this destination.");
  }
  return place;
}

/**
 * Approve, reject or move back to pending up to 50 photos of one place, one by one through setPhotoStatus
 * (so publishing, variants, cache invalidation and audit are exactly the single-photo behaviour).
 * - The place and the permission are checked once up front; a photo that isn't this place's gets
 *   `photo_not_found` without being touched. One photo failing never stops the rest.
 * - Approving into a place that has no main photo makes the first approved photo (in the given order) the main photo.
 */
export async function setPhotosStatus(
  placeId: string,
  rawIds: unknown,
  status: "pending" | "approved" | "rejected",
  actor: StaffActor,
): Promise<BatchStatusResult> {
  const ids = parseIds(rawIds);
  await placeForModeration(placeId, actor);
  const mine = new Set(
    (await db.select({ id: photos.id }).from(photos).where(and(eq(photos.placeId, placeId), inArray(photos.id, ids)))).map((r) => r.id),
  );

  const results: BatchItemResult[] = [];
  for (const id of ids) {
    if (!mine.has(id)) {
      results.push({ id, ok: false, code: "photo_not_found", message: "Photo not found for this place." });
      continue;
    }
    try {
      await setPhotoStatus(id, status, actor);
      results.push({ id, ok: true });
    } catch (err) {
      if (!(err instanceof PhotoIntakeError)) {
        console.error("[photos] batch status failed:", id, err instanceof Error ? err.name : "error");
        results.push({ id, ok: false, code: "invalid", message: "Something went wrong on our side." });
      } else {
        results.push({ id, ok: false, code: err.code, message: err.message });
      }
    }
  }

  let mainPhotoId: string | null = null;
  if (status === "approved") {
    for (const r of results) {
      if (!r.ok) continue;
      if (await setCoverIfNone(placeId, r.id, actor).catch(() => false)) mainPhotoId = r.id;
      break; // only the first approved photo is a candidate
    }
  }
  return { results, mainPhotoId };
}

/**
 * Save a new order for a place's photos in one transaction: `orderedIds[i]` gets sort_order i. Every id must
 * belong to the place (nothing is written otherwise). The main photo always shows first publicly, whatever its
 * number. Needs photo.approve for the place's destination. Revalidates public data.
 */
export async function reorderPhotos(placeId: string, rawIds: unknown, actor: StaffActor): Promise<void> {
  const ids = z.array(z.uuid()).min(1).max(200).safeParse(rawIds);
  if (!ids.success || new Set(ids.data).size !== ids.data.length) throw new PhotoIntakeError("invalid", "That order isn't valid.");
  const place = await placeForModeration(placeId, actor);
  await db.transaction(async (tx) => {
    // Serialise with other reorders and cover changes of this place.
    await tx.select({ id: places.id }).from(places).where(eq(places.id, placeId)).for("update");
    const found = await tx.select({ id: photos.id }).from(photos).where(and(eq(photos.placeId, placeId), inArray(photos.id, ids.data)));
    if (found.length !== ids.data.length) throw new PhotoIntakeError("photo_not_found", "One of these photos isn't part of this place.");
    // One statement: sort_order = position in the array.
    const positions = sql.join(ids.data.map((id, i) => sql`(${id}::uuid, ${i}::int)`), sql`, `);
    await tx.execute(
      sql`update ${photos} set sort_order = v.pos, updated_at = now() from (values ${positions}) as v(id, pos) where ${photos.id} = v.id and ${photos.placeId} = ${placeId}`,
    );
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "photo.reorder",
      entityType: "place",
      entityId: placeId,
      after: { order: ids.data },
    });
  });
  revalidatePublicData([place.destinationSlug]);
  await enqueueSeoRefresh({ placeIds: [placeId] });
}
