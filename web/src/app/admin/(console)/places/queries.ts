import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, ne, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, categories, destinations, photos, placeIdentifiers, planItems, places, slugRedirects, user } from "@/db/schema";
import type { Staff } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { photoSrc } from "@/lib/photos/url";
import type { z } from "zod";
import type { listFilterSchema } from "./schemas";

export const PAGE_SIZE = 25;

/** Escapes `%`, `_` and `\` so user text is matched literally by LIKE. */
export const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Destinations this staff member may edit places in (all for admins and unscoped moderators). */
export async function editableDestinations(staff: Staff) {
  const rows = await db.select({ id: destinations.id, name: destinations.name }).from(destinations).orderBy(asc(destinations.sortOrder), asc(destinations.name));
  return rows.filter((d) => can(staff, "place.edit", { destinationId: d.id }));
}

export const allCategories = () => db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.sortOrder), asc(categories.name));

export async function listPlaceRows(filters: z.infer<typeof listFilterSchema>, destinationIds: string[]) {
  const { q, destination, category, status, page } = filters;
  const allowed = destination ? destinationIds.filter((id) => id === destination) : destinationIds;
  if (!allowed.length) return { rows: [], total: 0 };
  const where: SQL | undefined = and(
    inArray(places.destinationId, allowed),
    q ? ilike(places.name, `%${escapeLike(q)}%`) : undefined,
    category ? eq(places.categoryId, category) : undefined,
    // Merged places are gone for everyday work; they appear when asked for.
    status ? eq(places.status, status) : ne(places.status, "merged"),
  );

  const [{ total }] = await db.select({ total: count() }).from(places).where(where);
  const rows = await db
    .select({
      id: places.id,
      name: places.name,
      status: places.status,
      area: places.area,
      updatedAt: places.updatedAt,
      destinationId: places.destinationId,
      destinationName: destinations.name,
      categoryName: categories.name,
    })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .innerJoin(categories, eq(categories.id, places.categoryId))
    .where(where)
    .orderBy(desc(places.updatedAt), desc(places.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  // Cover thumbnails in one query (approved photos, cover first), not one per row.
  const covers = new Map<string, string>();
  if (rows.length) {
    const photoRows = await db
      .select()
      .from(photos)
      .where(and(inArray(photos.placeId, rows.map((r) => r.id)), eq(photos.status, "approved")))
      .orderBy(desc(photos.isCover), asc(photos.sortOrder), asc(photos.createdAt));
    for (const p of photoRows) if (!covers.has(p.placeId)) covers.set(p.placeId, photoSrc(p, 160));
  }
  return { rows: rows.map((r) => ({ ...r, cover: covers.get(r.id) ?? null })), total };
}

export async function getPlaceDetail(id: string) {
  const [row] = await db
    .select({
      place: places,
      destinationName: destinations.name,
      destinationSlug: destinations.slug,
      categoryName: categories.name,
    })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .innerJoin(categories, eq(categories.id, places.categoryId))
    .where(eq(places.id, id))
    .limit(1);
  if (!row) return null;

  const [identifiers, history, [photoCount], [planCount], redirects, mergedInto] = await Promise.all([
    db.select({ kind: placeIdentifiers.kind, value: placeIdentifiers.valueNormalized }).from(placeIdentifiers).where(eq(placeIdentifiers.placeId, id)).orderBy(asc(placeIdentifiers.kind)),
    db
      .select({
        id: auditLog.id,
        action: auditLog.action,
        actorType: auditLog.actorType,
        actorName: user.name,
        before: auditLog.before,
        after: auditLog.after,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .leftJoin(user, eq(user.id, auditLog.actorId))
      .where(and(eq(auditLog.entityType, "place"), eq(auditLog.entityId, id)))
      .orderBy(desc(auditLog.createdAt))
      .limit(50),
    db.select({ n: count() }).from(photos).where(eq(photos.placeId, id)),
    db.select({ n: count() }).from(planItems).where(eq(planItems.placeId, id)),
    db.select({ oldSlug: slugRedirects.oldSlug }).from(slugRedirects).where(eq(slugRedirects.placeId, id)),
    row.place.mergedIntoId
      ? db.select({ id: places.id, name: places.name }).from(places).where(eq(places.id, row.place.mergedIntoId)).limit(1)
      : Promise.resolve([]),
  ]);
  return {
    ...row,
    identifiers,
    history,
    redirects: redirects.map((r) => r.oldSlug),
    counts: { photos: photoCount.n, identifiers: identifiers.length, planItems: planCount.n },
    mergedInto: mergedInto[0] ?? null,
  };
}
export type PlaceDetail = NonNullable<Awaited<ReturnType<typeof getPlaceDetail>>>;
