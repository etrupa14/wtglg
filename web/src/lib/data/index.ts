/**
 * Read-only data access for the visitor screens, backed by the database.
 * Visitors only ever see APPROVED places and photos in ACTIVE destinations.
 *
 * Every read is a `"use cache"` function tagged for on-demand revalidation (see revalidatePublicData),
 * so pages prerender and stay fast; `cacheLife("minutes")` is the safety net if a revalidation is missed.
 *
 * Build safety: `next build` also runs in places with no database (the Docker image build) or an
 * empty one. During the production build only, a failed query degrades to an empty result instead of
 * failing the build; at runtime errors are thrown as usual. The prerendered pages are then a thin
 * shell that refreshes within `cacheLife`'s revalidate window once real data is reachable.
 */
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { and, asc, desc, eq, getTableColumns, inArray, or, sql } from "drizzle-orm";
import { categories, destinations, neighbourhoods, photoPermissions, photos, placeTags, places, seoPages, slugRedirects, tagGroups, tags } from "@/db/schema";
import { groupForCategory } from "../places/tag-rules";
import { photoSrc } from "../photos/url";
import { isSeoPermittedPhoto } from "../seo/photo-rights";
import { SEO_TAG } from "../seo/tags";
import type { Category, CategorySlug, Destination, Photo, PhotoTone, Place, PlaceLabel } from "../types";

export { categoryName, placeCategoryName } from "../categories";

export type DestinationSummary = Destination & { placeCount: number };
export type PhotoWithPlace = Photo & { place: Pick<Place, "slug" | "destinationSlug" | "name" | "category"> };

/** Tag on every list that spans destinations. */
export const PLACES_TAG = "places";
/** Tag on the category list; it also changes every place label, so revalidatePublicData expires it too. */
export const CATEGORIES_TAG = "categories";
export const destinationTag = (slug: string) => `destination:${slug}`;

/**
 * Expire cached visitor data after a change. Call it after the change is committed.
 * `destinationSlugs` are the destinations whose places changed; the cross-destination lists
 * (home, near me, top picks) and the category list are always refreshed. Expires immediately (read-your-own-writes) and works
 * from Server Actions and Route Handlers.
 */
export function revalidatePublicData(destinationSlugs: Iterable<string> = []): void {
  for (const tag of new Set([PLACES_TAG, CATEGORIES_TAG, ...[...destinationSlugs].map(destinationTag)])) {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch (error) {
      // Outside a request (scripts, queue workers, tests) there is no cache to expire and Next throws.
      // The change is already committed, so don't fail it; `cacheLife` is the safety net.
      console.warn(`[data] could not revalidate "${tag}": ${(error as Error).message}`);
    }
  }
}

// ---------------------------------------------------------------- plumbing

type Db = typeof import("@/db").db;

const BUILD_QUERY_TIMEOUT_MS = 8000;
const isProductionBuild = () => process.env.NEXT_PHASE === "phase-production-build";

/**
 * Runs a read. The db module is imported lazily because it throws when DATABASE_URL is unset,
 * which must not break `next build` in the Docker image.
 */
async function read<T>(query: (db: Db) => Promise<T>, buildFallback: T): Promise<T> {
  const run = async () => query((await import("@/db")).db);
  if (!isProductionBuild()) return run();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("database query timed out")), BUILD_QUERY_TIMEOUT_MS);
  });
  try {
    return await Promise.race([run(), timeout]);
  } catch (error) {
    console.warn(`[data] database unavailable during build, prerendering without data: ${(error as Error).message}`);
    return buildFallback;
  } finally {
    clearTimeout(timer);
  }
}

const TONES: PhotoTone[] = ["blue", "violet", "neutral"];
const DEFAULT_RATIO = 0.75;

type PhotoRow = typeof photos.$inferSelect & { permission?: (typeof photoPermissions.$inferSelect)["permission"] | null };
type PlaceRow = {
  place: typeof places.$inferSelect;
  destinationSlug: string;
  categorySlug: string;
  categoryName: string;
  neighbourhoodName: string | null;
  neighbourhoodSlug: string | null;
};

const toPhoto = (row: PhotoRow, index: number): Photo => ({
  id: row.id,
  src: photoSrc(row, 960),
  tone: TONES[index % TONES.length],
  ratio: row.width && row.height ? Math.round((row.height / row.width) * 1000) / 1000 : DEFAULT_RATIO,
  caption: row.caption,
  credit: row.credit,
  sourceUrl: row.sourceUrl ?? undefined,
  status: "approved",
  permitted: isSeoPermittedPhoto({ permission: row.permission ?? null, source: row.source ?? null, submittedByStaff: Boolean(row.submittedByStaffId), sourceUrl: row.sourceUrl, credit: row.credit }),
});

function toPlace({ place, destinationSlug, categorySlug, categoryName, neighbourhoodName, neighbourhoodSlug }: PlaceRow, placePhotos: PhotoRow[], labels: PlaceLabel[]): Place {
  return {
    id: place.id,
    slug: place.slug,
    destinationSlug,
    name: place.name,
    category: categorySlug as CategorySlug,
    categoryName,
    tags: [
      ...(place.verifiedAt ? (["verified"] as const) : []),
      ...(place.isHiddenGem ? (["gem"] as const) : []),
      ...(place.isCommunityPick ? (["community"] as const) : []),
    ],
    labels,
    verifiedAt: place.verifiedAt?.toISOString(),
    ownerVerifiedAt: place.ownerVerifiedAt?.toISOString(),
    status: place.status,
    location: { lat: place.location.y, lng: place.location.x },
    ...(neighbourhoodName && neighbourhoodSlug ? { neighbourhood: { name: neighbourhoodName, slug: neighbourhoodSlug } } : {}),
    area: place.area,
    address: place.address,
    description: place.description,
    hours: place.hours ?? undefined,
    tip: place.tip ?? undefined,
    photos: placePhotos.map(toPhoto),
    updatedAt: place.updatedAt.toISOString(),
    ...(place.phone ? { phone: place.phone } : {}),
    ...(place.website ? { website: place.website } : {}),
  };
}

export type PlaceRef = { destinationSlug: string; slug: string };

/** Approved places in active destinations, with their approved photos (cover first) and tags. Three queries, no N+1. */
async function queryPublicPlaces(
  db: Db,
  destinationSlug?: string,
  placeSlug?: string,
  refs?: PlaceRef[],
  ids?: string[],
): Promise<Place[]> {
  if (ids && !ids.length) return [];
  const rows = await db
    .select({
      place: places,
      destinationSlug: destinations.slug,
      categorySlug: categories.slug,
      categoryName: categories.name,
      neighbourhoodName: neighbourhoods.name,
      neighbourhoodSlug: neighbourhoods.slug,
    })
    .from(places)
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .innerJoin(categories, eq(places.categoryId, categories.id))
    .leftJoin(neighbourhoods, eq(places.neighbourhoodId, neighbourhoods.id))
    .where(
      and(
        eq(places.status, "approved"),
        eq(destinations.isActive, true),
        destinationSlug ? eq(destinations.slug, destinationSlug) : undefined,
        placeSlug ? eq(places.slug, placeSlug) : undefined,
        refs ? or(...refs.map((r) => and(eq(destinations.slug, r.destinationSlug), eq(places.slug, r.slug)))) : undefined,
        ids ? inArray(places.id, ids) : undefined,
      ),
    )
    .orderBy(asc(places.publishedAt), asc(places.name));
  if (!rows.length) return [];

  const photoRows = await db
    .select({ ...getTableColumns(photos), permission: photoPermissions.permission })
    .from(photos)
    .leftJoin(photoPermissions, eq(photoPermissions.photoId, photos.id))
    .where(
      and(
        inArray(
          photos.placeId,
          rows.map((r) => r.place.id),
        ),
        eq(photos.status, "approved"),
      ),
    )
    .orderBy(desc(photos.isCover), asc(photos.sortOrder), asc(photos.createdAt));
  const byPlace = Map.groupBy(photoRows, (p) => p.placeId);

  // Active tags only (retired ones stay on places but aren't shown); each under the group that applies to the place's category.
  const [tagRows, groupRows] = await Promise.all([
    db
      .select({ placeId: placeTags.placeId, slug: tags.slug, label: tags.label, icon: tags.icon, groupId: tags.groupId, alsoInGroupIds: tags.alsoInGroupIds, sortOrder: tags.sortOrder })
      .from(placeTags)
      .innerJoin(tags, eq(placeTags.tagId, tags.id))
      .where(
        and(
          inArray(
            placeTags.placeId,
            rows.map((r) => r.place.id),
          ),
          eq(tags.active, true),
        ),
      ),
    db.select().from(tagGroups),
  ]);
  const groupsById = new Map(groupRows.map((g) => [g.id, g]));
  const tagsByPlace = Map.groupBy(tagRows, (t) => t.placeId);
  const labelsFor = (placeId: string, categoryId: string): PlaceLabel[] =>
    (tagsByPlace.get(placeId) ?? [])
      .map((t) => ({ t, g: groupForCategory(t, groupsById, categoryId) }))
      .filter((x): x is { t: (typeof tagRows)[number]; g: (typeof groupRows)[number] } => Boolean(x.g))
      .sort((a, b) => a.g.sortOrder - b.g.sortOrder || a.t.sortOrder - b.t.sortOrder || a.t.label.localeCompare(b.t.label))
      .map(({ t, g }) => ({ slug: t.slug, label: t.label, icon: t.icon, group: g.label, groupSlug: g.slug, single: g.single, scoped: g.categoryIds.length > 0 }));

  // Places with a real photo come first: the list sells with pictures.
  return rows
    .map((r) => toPlace(r, byPlace.get(r.place.id) ?? [], labelsFor(r.place.id, r.place.categoryId)))
    .sort((a, b) => Number(!a.photos[0]?.src) - Number(!b.photos[0]?.src));
}

// ---------------------------------------------------------------- reads

const destinationColumns = {
  slug: destinations.slug,
  name: destinations.name,
  kind: destinations.kind,
  province: destinations.province,
  islandGroup: destinations.islandGroup,
  center: destinations.center,
  tagline: destinations.tagline,
  isActive: destinations.isActive,
};

type DestinationRow = {
  [K in keyof typeof destinationColumns]: (typeof destinationColumns)[K]["_"]["data"];
} & { placeCount: number };

const toDestination = (d: DestinationRow): DestinationSummary => ({
  slug: d.slug,
  name: d.name,
  kind: d.kind,
  province: d.province,
  islandGroup: d.islandGroup,
  center: { lat: d.center.y, lng: d.center.x },
  tagline: d.tagline,
  isActive: d.isActive,
  placeCount: d.placeCount,
});

// Literal table names on purpose: interpolating `destinations.id` inside a select-list subquery rendered it
// unqualified and the count came back 0.
const placeCount = sql<number>`(select count(*)::int from places p where p.destination_id = destinations.id and p.status = 'approved')`;

/** Active destinations, with their approved-place count (which may be 0: a new destination is browsable while it is still empty). */
export async function listDestinations(): Promise<DestinationSummary[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PLACES_TAG);
  const rows = await read(
    (db) =>
      db
        .select({ ...destinationColumns, placeCount })
        .from(destinations)
        .where(eq(destinations.isActive, true))
        .orderBy(asc(destinations.sortOrder), asc(destinations.name)),
    [],
  );
  return rows.map(toDestination);
}

export async function getDestination(slug: string): Promise<DestinationSummary | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(destinationTag(slug));
  const rows = await read(
    (db) =>
      db
        .select({ ...destinationColumns, placeCount })
        .from(destinations)
        .where(and(eq(destinations.slug, slug), eq(destinations.isActive, true)))
        .limit(1),
    [],
  );
  return rows[0] ? toDestination(rows[0]) : null;
}

export async function listCategories(): Promise<Category[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CATEGORIES_TAG);
  const rows = await read(
    (db) =>
      db
        .select({ slug: categories.slug, name: categories.name, plural: categories.plural })
        .from(categories)
        .orderBy(asc(categories.sortOrder), asc(categories.name)),
    [],
  );
  return rows.map((c) => ({ slug: c.slug as CategorySlug, name: c.name, plural: c.plural }));
}

export async function listPlaces(destinationSlug?: string): Promise<Place[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(destinationSlug ? destinationTag(destinationSlug) : PLACES_TAG);
  return read((db) => queryPublicPlaces(db, destinationSlug), []);
}

export async function getPlace(destinationSlug: string, slug: string): Promise<Place | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(destinationTag(destinationSlug));
  const found = await read((db) => queryPublicPlaces(db, destinationSlug, slug), []);
  return found[0] ?? null;
}

/**
 * Many places in one query (shared plan links). Public places only; unknown, unpublished and
 * duplicate refs are dropped. Results follow the order of `refs`.
 */
export async function getPlacesByRefs(refs: PlaceRef[]): Promise<Place[]> {
  "use cache";
  cacheLife("minutes");
  for (const slug of new Set(refs.map((r) => r.destinationSlug))) cacheTag(destinationTag(slug));
  if (!refs.length) return [];
  const found = await read((db) => queryPublicPlaces(db, undefined, undefined, refs), []);
  const key = (destinationSlug: string, slug: string) => `${destinationSlug}/${slug}`;
  const byRef = new Map(found.map((p) => [key(p.destinationSlug, p.slug), p]));
  const ordered = refs.map((r) => byRef.get(key(r.destinationSlug, r.slug)));
  return [...new Set(ordered)].filter((p) => p !== undefined);
}

/**
 * Where an old place URL now lives (the place was renamed or merged), or null. Only published places
 * in active destinations count. Tagged with the old and the current destination so either one's
 * revalidation refreshes it.
 */
export async function getPlaceRedirect(destinationSlug: string, oldSlug: string): Promise<{ destinationSlug: string; slug: string } | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(destinationTag(destinationSlug));
  const rows = await read(
    (db) =>
      db
        .select({ destinationSlug: destinations.slug, slug: places.slug })
        .from(slugRedirects)
        .innerJoin(places, eq(slugRedirects.placeId, places.id))
        .innerJoin(destinations, eq(places.destinationId, destinations.id))
        .where(
          and(
            eq(slugRedirects.oldSlug, oldSlug),
            inArray(
              slugRedirects.destinationId,
              db.select({ id: destinations.id }).from(destinations).where(eq(destinations.slug, destinationSlug)),
            ),
            eq(places.status, "approved"),
            eq(destinations.isActive, true),
          ),
        )
        .limit(1),
    [],
  );
  const target = rows[0] ?? null;
  if (target) cacheTag(destinationTag(target.destinationSlug));
  return target;
}

/** Places staff marked as hidden gems or community picks, across all destinations. */
export async function listTopPicks(limit = 8): Promise<Place[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PLACES_TAG);
  const all = await read((db) => queryPublicPlaces(db), []);
  return all.filter((p) => p.tags.length > 0).slice(0, limit);
}

/** The newest approved photos, with the place they belong to. */
export async function listRecentPhotos(limit = 12): Promise<PhotoWithPlace[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PLACES_TAG);
  const all = await read((db) => queryPublicPlaces(db), []);
  return all
    .flatMap((p) => p.photos.slice(0, 1).map((ph) => ({ ...ph, place: { slug: p.slug, destinationSlug: p.destinationSlug, name: p.name, category: p.category } })))
    .slice(0, limit);
}

/** Path segment used when there is nothing to prerender; pages 404 on it. See the `generateStaticParams` notes in the pages. */
export const PLACEHOLDER_PARAM = "__placeholder__";

/**
 * Every public place path, for prerendering. Cache Components rejects an empty `generateStaticParams`
 * (empty DB, or no DB during the Docker build), so an empty list becomes one placeholder path whose page
 * calls `notFound()`. Real places not yet known at build time render on demand and are cached.
 */
export async function listPlaceParams(): Promise<{ city: string; place: string }[]> {
  const found = (await listPlaces()).map((p) => ({ city: p.destinationSlug, place: p.slug }));
  return found.length ? found : [{ city: PLACEHOLDER_PARAM, place: PLACEHOLDER_PARAM }];
}

/** Destination paths for prerendering, with the same placeholder rule as listPlaceParams. */
export async function listDestinationParams(): Promise<{ city: string }[]> {
  const found = (await listDestinations()).map((d) => ({ city: d.slug }));
  return found.length ? found : [{ city: PLACEHOLDER_PARAM }];
}

// ---------------------------------------------------------------- neighbourhoods

export type PublicNeighbourhood = { id: string; name: string; slug: string; aliases: string[]; placeCount: number };
export type NeighbourhoodOption = { name: string; slug: string; aliases: string[]; citySlug: string; cityName: string; placeCount: number };

/** A city's neighbourhoods with their approved-place count, A-Z (empty ones included; pages 404 on them). */
export async function listCityNeighbourhoods(citySlug: string): Promise<PublicNeighbourhood[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(destinationTag(citySlug));
  return read(
    (db) =>
      db
        .select({
          id: neighbourhoods.id,
          name: neighbourhoods.name,
          slug: neighbourhoods.slug,
          aliases: neighbourhoods.aliases,
          placeCount: sql<number>`(select count(*)::int from places p where p.neighbourhood_id = ${neighbourhoods.id} and p.status = 'approved')`,
        })
        .from(neighbourhoods)
        .innerJoin(destinations, eq(destinations.id, neighbourhoods.destinationId))
        .where(and(eq(destinations.slug, citySlug), eq(destinations.isActive, true)))
        .orderBy(asc(neighbourhoods.name)),
    [],
  );
}

export async function getNeighbourhood(citySlug: string, slug: string): Promise<PublicNeighbourhood | null> {
  return (await listCityNeighbourhoods(citySlug)).find((n) => n.slug === slug) ?? null;
}

/** Neighbourhoods with at least one approved place, in every active city: the home search offers them next to cities. */
export async function listNeighbourhoodOptions(): Promise<NeighbourhoodOption[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PLACES_TAG);
  const rows = await read(
    (db) =>
      db
        .select({
          name: neighbourhoods.name,
          slug: neighbourhoods.slug,
          aliases: neighbourhoods.aliases,
          citySlug: destinations.slug,
          cityName: destinations.name,
          placeCount: sql<number>`(select count(*)::int from places p where p.neighbourhood_id = ${neighbourhoods.id} and p.status = 'approved')`,
        })
        .from(neighbourhoods)
        .innerJoin(destinations, eq(destinations.id, neighbourhoods.destinationId))
        .where(eq(destinations.isActive, true))
        .orderBy(asc(neighbourhoods.name)),
    [],
  );
  return rows.filter((r) => r.placeCount > 0);
}

/** The middle of a neighbourhood: the centroid of its approved places, else the city centre. */
export async function getNeighbourhoodCentre(citySlug: string, slug: string): Promise<{ lat: number; lng: number } | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(destinationTag(citySlug));
  type Row = { lat: number | null; lng: number | null; clat: number; clng: number };
  const rows: Row[] = await read(
    async (db) =>
      [...(await db.execute<Row>(sql`
        select st_y(st_centroid(st_collect(st_setsrid(p.location, 4326)))) as lat, st_x(st_centroid(st_collect(st_setsrid(p.location, 4326)))) as lng,
               st_y(d.center) as clat, st_x(d.center) as clng
        from destinations d
        join neighbourhoods n on n.destination_id = d.id and n.slug = ${slug}
        left join places p on p.neighbourhood_id = n.id and p.status = 'approved'
        where d.slug = ${citySlug} and d.is_active
        group by d.center`))],
    [] as Row[],
  );
  const r = rows[0];
  if (!r) return null;
  return r.lat !== null && r.lng !== null ? { lat: Number(r.lat), lng: Number(r.lng) } : { lat: Number(r.clat), lng: Number(r.clng) };
}

// ---------------------------------------------------------------- distance (PostGIS, across city borders)

export type NearbyPlace = { place: Place; km: number };

const round = (n: number, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits;

/**
 * Approved places in active cities within `radiusKm` of a point, nearest first, across city borders: the city is a
 * filter, not a gate. PostGIS does the distance (geography, metres); the places then load with photos and tags.
 * The point is rounded to ~100 m so cache entries are shared; this is for places and city/neighbourhood centres,
 * never a visitor's own location (that stays in the browser, see /near).
 */
export async function listNearbyPlaces(at: { lat: number; lng: number }, opts: { radiusKm?: number; limit?: number; excludeId?: string } = {}): Promise<NearbyPlace[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PLACES_TAG);
  const lat = round(at.lat);
  const lng = round(at.lng);
  const radiusM = Math.round((opts.radiusKm ?? 25) * 1000);
  const limit = Math.min(opts.limit ?? 60, 200);
  return read(async (db) => {
    const here = sql`st_setsrid(st_makepoint(${lng}, ${lat}), 4326)::geography`;
    const hits = await db.execute<{ id: string; km: number }>(sql`
      select p.id, st_distance(p.location::geography, ${here}) / 1000.0 as km
      from places p join destinations d on d.id = p.destination_id
      where p.status = 'approved' and d.is_active
        and st_dwithin(p.location::geography, ${here}, ${radiusM})
        ${opts.excludeId ? sql`and p.id <> ${opts.excludeId}` : sql``}
      order by km asc, p.id
      limit ${limit}`);
    if (!hits.length) return [];
    const loaded = await queryPublicPlaces(db, undefined, undefined, undefined, hits.map((h) => h.id));
    const byId = new Map(loaded.map((p) => [p.id, p]));
    return hits.flatMap((h) => {
      const place = byId.get(h.id);
      return place ? [{ place, km: Number(h.km) }] : [];
    });
  }, []);
}

// ---------------------------------------------------------------- SEO tables (filled by the seo.refresh job)

export type SeoPageSummary = { path: string; kind: "topic" | "neighbourhood" | "neighbourhood_topic"; topic: string | null; neighbourhoodSlug: string | null; placeCount: number; indexable: boolean; lastmod: string };

/** A city's landing pages that are live (indexable), for internal links on the city and neighbourhood pages. */
export async function listLiveSeoPages(citySlug: string): Promise<SeoPageSummary[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(SEO_TAG, destinationTag(citySlug));
  const rows = await read(
    (db) =>
      db
        .select({ path: seoPages.path, kind: seoPages.kind, topic: seoPages.topic, neighbourhoodSlug: neighbourhoods.slug, placeCount: seoPages.placeCount, indexable: seoPages.indexable, lastmod: seoPages.lastmod })
        .from(seoPages)
        .innerJoin(destinations, eq(destinations.id, seoPages.destinationId))
        .leftJoin(neighbourhoods, eq(neighbourhoods.id, seoPages.neighbourhoodId))
        .where(and(eq(destinations.slug, citySlug), eq(seoPages.indexable, true)))
        .orderBy(desc(seoPages.placeCount), asc(seoPages.path)),
    [],
  );
  return rows.map((r) => ({ ...r, lastmod: r.lastmod.toISOString() }));
}

export type SitemapData = {
  cities: { slug: string; lastmod: string | null }[];
  pages: { path: string; lastmod: string }[];
  places: { path: string; lastmod: string }[];
};

/** Everything the sitemap lists: active cities with places, indexable landing pages, approved places. */
export async function getSitemapData(): Promise<SitemapData> {
  "use cache";
  cacheLife("hours");
  cacheTag(PLACES_TAG, SEO_TAG);
  return read(
    async (db) => {
      const [cityRows, pageRows, placeRows] = await Promise.all([
        db.execute<{ slug: string; lastmod: Date | string | null }>(sql`
          select d.slug, max(p.updated_at) as lastmod from destinations d
          join places p on p.destination_id = d.id and p.status = 'approved'
          where d.is_active group by d.slug, d.sort_order order by d.sort_order, d.slug`),
        db
          .select({ path: seoPages.path, lastmod: seoPages.lastmod })
          .from(seoPages)
          .innerJoin(destinations, eq(destinations.id, seoPages.destinationId))
          .where(and(eq(seoPages.indexable, true), eq(destinations.isActive, true)))
          .orderBy(asc(seoPages.path)),
        db
          .select({ slug: places.slug, citySlug: destinations.slug, lastmod: places.updatedAt })
          .from(places)
          .innerJoin(destinations, eq(destinations.id, places.destinationId))
          .where(and(eq(places.status, "approved"), eq(destinations.isActive, true)))
          .orderBy(asc(destinations.slug), asc(places.slug)),
      ]);
      const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
      return {
        cities: cityRows.map((c) => ({ slug: c.slug, lastmod: iso(c.lastmod) })),
        pages: pageRows.map((p) => ({ path: p.path, lastmod: p.lastmod.toISOString() })),
        places: placeRows.map((p) => ({ path: `/${p.citySlug}/${p.slug}`, lastmod: p.lastmod.toISOString() })),
      };
    },
    { cities: [], pages: [], places: [] },
  );
}
