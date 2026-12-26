import "server-only";
import { and, asc, count, desc, eq, ilike, inArray, ne, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, businessInvites, categories, destinations, photos, neighbourhoods, placeIdentifiers, planItems, places, seoPlaceScores, slugRedirects, user } from "@/db/schema";
import type { Staff } from "@/lib/auth/session";
import { can, canAnywhere } from "@/lib/permissions";
import { photoSrc } from "@/lib/photos/url";
import { suggestedNeighbourhoods } from "@/lib/neighbourhoods/suggestions";
import { listTagGroups, placeTagSlugs } from "@/lib/places";
import type { TagGroupOption } from "./PlaceFields";
import type { z } from "zod";
import type { listFilterSchema } from "./schemas";

export const PAGE_SIZE = 25;

/** Escapes `%`, `_` and `\` so user text is matched literally by LIKE. */
export const escapeLike = (v: string) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Destinations this staff member may add places in (all when they have no scopes). */
export async function editableDestinations(staff: Staff) {
  const rows = await db.select({ id: destinations.id, name: destinations.name }).from(destinations).orderBy(asc(destinations.sortOrder), asc(destinations.name));
  return rows.filter((d) => can(staff, "place.contribute", { destinationId: d.id }));
}

/** The active tags by group, for the editor's chips (it shows the groups that apply to the chosen category). */
export async function allTagGroups(): Promise<TagGroupOption[]> {
  const groups = await listTagGroups(db, { activeOnly: true });
  return groups
    .filter((g) => g.tags.length > 0)
    .map((g) => ({ slug: g.slug, label: g.label, single: g.single, categoryIds: g.categoryIds, tags: g.tags.map((t) => ({ slug: t.slug, label: t.label, icon: t.icon })) }));
}

export const allCategories = () => db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.sortOrder), asc(categories.name));

/** The places list. Collaborators see only the places they added. */
export async function listPlaceRows(filters: z.infer<typeof listFilterSchema>, destinationIds: string[], staff: Staff) {
  const { q, destination, category, status, page } = filters;
  const allowed = destination ? destinationIds.filter((id) => id === destination) : destinationIds;
  if (!allowed.length) return { rows: [], total: 0 };
  const where: SQL | undefined = and(
    inArray(places.destinationId, allowed),
    canAnywhere(staff, "place.edit") ? undefined : eq(places.createdById, staff.id),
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
      slug: places.slug,
      status: places.status,
      area: places.area,
      updatedAt: places.updatedAt,
      destinationSlug: destinations.slug,
      seoScore: seoPlaceScores.score,
      destinationId: places.destinationId,
      destinationName: destinations.name,
      categoryName: categories.name,
    })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .innerJoin(categories, eq(categories.id, places.categoryId))
    .leftJoin(seoPlaceScores, eq(seoPlaceScores.placeId, places.id))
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

  const [identifiers, history, [photoCount], [planCount], redirects, mergedInto, tagSlugs] = await Promise.all([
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
      ? db
          .select({ id: places.id, name: places.name, slug: places.slug, citySlug: destinations.slug })
          .from(places)
          .innerJoin(destinations, eq(destinations.id, places.destinationId))
          .where(eq(places.id, row.place.mergedIntoId))
          .limit(1)
      : Promise.resolve([]),
    placeTagSlugs(db, id),
  ]);
  const verifiedBy = row.place.verifiedById
    ? ((await db.select({ name: user.name }).from(user).where(eq(user.id, row.place.verifiedById)).limit(1))[0]?.name ?? null)
    : null;
  // Owner verified: who answered the invite that verified it (name and role only; contact details stay on the invite).
  const ownerInvite = row.place.ownerVerifiedInviteId
    ? ((await db
        .select({ name: businessInvites.responderName, role: businessInvites.responderRole })
        .from(businessInvites)
        .where(eq(businessInvites.id, row.place.ownerVerifiedInviteId))
        .limit(1))[0] ?? null)
    : null;
  return {
    ...row,
    verifiedByName: verifiedBy,
    ownerVerifiedBy: ownerInvite ? { name: ownerInvite.name, role: ownerInvite.role } : null,
    tagSlugs,
    identifiers,
    history,
    redirects: redirects.map((r) => r.oldSlug),
    counts: { photos: photoCount.n, identifiers: identifiers.length, planItems: planCount.n },
    mergedInto: mergedInto[0] ?? null,
  };
}
export type PlaceDetail = NonNullable<Awaited<ReturnType<typeof getPlaceDetail>>>;

/** The place that already owns this Facebook page (identifier `facebook.com/...`), following a merge to the place that was kept. */
export async function placeByFacebookIdentifier(identifier: string) {
  const [hit] = await db
    .select({ id: places.id, name: places.name, destinationId: places.destinationId, mergedIntoId: places.mergedIntoId })
    .from(placeIdentifiers)
    .innerJoin(places, eq(places.id, placeIdentifiers.placeId))
    .where(and(eq(placeIdentifiers.kind, "facebook_url"), eq(placeIdentifiers.valueNormalized, identifier)))
    .limit(1);
  if (!hit) return null;
  if (!hit.mergedIntoId) return hit;
  const [kept] = await db.select({ id: places.id, name: places.name, destinationId: places.destinationId, mergedIntoId: places.mergedIntoId }).from(places).where(eq(places.id, hit.mergedIntoId)).limit(1);
  return kept ?? hit;
}

/** Destinations (among `ids`) that have at least one place, for the list's city filter. */
export async function destinationsWithPlaces(ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await db.selectDistinct({ id: places.destinationId }).from(places).where(and(inArray(places.destinationId, ids), ne(places.status, "merged")));
  return rows.map((r) => r.id);
}

/** The editor's neighbourhood picker: each city's neighbourhoods (A-Z) and where this staff member may add one. */
export async function neighbourhoodPickerData(staff: Staff, destinationIds: string[]) {
  const rows = destinationIds.length
    ? await db
        .select({ id: neighbourhoods.id, name: neighbourhoods.name, aliases: neighbourhoods.aliases, destinationId: neighbourhoods.destinationId })
        .from(neighbourhoods)
        .where(inArray(neighbourhoods.destinationId, destinationIds))
        .orderBy(asc(neighbourhoods.name))
    : [];
  const byCity: Record<string, { id: string; name: string; aliases: string[] }[]> = {};
  for (const r of rows) (byCity[r.destinationId] ??= []).push({ id: r.id, name: r.name, aliases: r.aliases });
  // Anyone who can add places here may name a new one; without neighbourhood.manage it is saved as text for the reviewer.
  const neighbourhoodCities = destinationIds.filter((id) => can(staff, "place.contribute", { destinationId: id }));
  // Well-known names not added yet.
  const cities = neighbourhoodCities.length
    ? await db.select({ id: destinations.id, slug: destinations.slug }).from(destinations).where(inArray(destinations.id, neighbourhoodCities))
    : [];
  const neighbourhoodSuggestions = Object.fromEntries(cities.map((c) => [c.id, suggestedNeighbourhoods(c.slug, byCity[c.id] ?? [])]));
  return { neighbourhoods: byCity, neighbourhoodCities, neighbourhoodSuggestions };
}
