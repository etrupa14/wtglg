import "server-only";
import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  categories,
  destinations,
  neighbourhoods,
  photoPermissions,
  photos,
  placeTags,
  places,
  seoPagePlaces,
  seoPages,
  seoPlaceScores,
  tags,
} from "@/db/schema";
import { destinationTag } from "../data";
import type { SeoRefreshJob } from "../jobs";
import { absoluteUrl } from "../site";
import { pingIndexNow } from "./indexnow";
import { computeCityPages, type ComputedPage, type PagePlace } from "./pages";
import { hasNote } from "./note";
import { isSeoPermittedPhoto } from "./photo-rights";
import { revalidateViaServer, type RevalidateRequest } from "./revalidate";
import { SCORE_VERSION, scorePlace, type ScoreInput } from "./score";
import { SEO_TAG } from "./tags";

/**
 * The SEO refresh job (queue `seo.refresh`, see src/lib/jobs). Queued after a place is created, edited, approved,
 * hidden, unhidden or merged, after its photos change, when the business answers its preview link (Owner verified,
 * photo permissions), when a report is handled, and when a neighbourhood changes; nightly for everything.
 *
 * 1. Scores: recomputes each place's score (0-100) and stores it with its breakdown and tips. A hash of the inputs
 *    makes an unchanged place a no-op.
 * 2. Pages: recomputes every landing page of each affected city from the city's approved places (computeCityPages),
 *    and stores the diff (count, indexable, members, lastmod). One transaction, a per-city advisory lock.
 * 3. Notify (outbox): every changed page and place URL is flagged `notify_pending` in the same transaction. After the
 *    commit, all pending URLs are revalidated (through the server, see ./revalidate) and sent to IndexNow when
 *    INDEXNOW_KEY is set; then the flags are cleared and emptied pages deleted.
 *
 * Idempotent and safe to retry: a second run with nothing new changes nothing and notifies nothing; if a notification
 * fails the job throws, the flags stay, and the retry (or the next run) sends them.
 */

export type SeoJobDeps = {
  revalidate: (req: RevalidateRequest) => Promise<void>;
  fetch: typeof fetch;
};

const defaultDeps: SeoJobDeps = { revalidate: (req) => revalidateViaServer(req), fetch: (...args) => fetch(...args) };

export type SeoRefreshResult = {
  scored: number;
  changedPlaces: number;
  changedPages: string[];
  notified: string[];
  revalidated: RevalidateRequest | null;
  indexNow: boolean;
};

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("base64url");

// ---------------------------------------------------------------- scope

async function scope(input: SeoRefreshJob): Promise<{ destinationIds: string[]; placeIds: string[] }> {
  const destinationIds = new Set(input.destinationIds ?? []);
  let placeIds = [...new Set(input.placeIds ?? [])];
  if (input.all) {
    for (const d of await db.select({ id: destinations.id }).from(destinations)) destinationIds.add(d.id);
    placeIds = (await db.select({ id: places.id }).from(places).where(ne(places.status, "merged"))).map((p) => p.id);
  } else if (placeIds.length) {
    // The city a place is in now, and any city it was listed in before (it may have moved).
    for (const r of await db.select({ id: places.destinationId }).from(places).where(inArray(places.id, placeIds))) destinationIds.add(r.id);
    const before = await db
      .select({ id: seoPages.destinationId })
      .from(seoPagePlaces)
      .innerJoin(seoPages, eq(seoPages.path, seoPagePlaces.path))
      .where(inArray(seoPagePlaces.placeId, placeIds));
    for (const r of before) destinationIds.add(r.id);
  }
  if (!input.all && destinationIds.size) {
    // Backfill: places in these cities that were never scored.
    const unscored = await db
      .select({ id: places.id })
      .from(places)
      .leftJoin(seoPlaceScores, eq(seoPlaceScores.placeId, places.id))
      .where(and(inArray(places.destinationId, [...destinationIds]), ne(places.status, "merged"), sql`${seoPlaceScores.placeId} is null`));
    placeIds = [...new Set([...placeIds, ...unscored.map((u) => u.id)])];
  }
  return { destinationIds: [...destinationIds], placeIds };
}

// ---------------------------------------------------------------- scores

type ScoreRow = { placeId: string; input: ScoreInput; hash: string; url: string; published: boolean; status: string };

async function loadScoreRows(placeIds: string[]): Promise<ScoreRow[]> {
  if (!placeIds.length) return [];
  const rows = await db
    .select({ place: places, destinationSlug: destinations.slug })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .where(inArray(places.id, placeIds));
  const ids = rows.map((r) => r.place.id);
  if (!ids.length) return [];
  const [photoRows, tagRows] = await Promise.all([
    db
      .select({ placeId: photos.placeId, caption: photos.caption, credit: photos.credit, sourceUrl: photos.sourceUrl, source: photos.source, staff: photos.submittedByStaffId, permission: photoPermissions.permission })
      .from(photos)
      .leftJoin(photoPermissions, eq(photoPermissions.photoId, photos.id))
      .where(and(inArray(photos.placeId, ids), eq(photos.status, "approved")))
      .orderBy(desc(photos.isCover), asc(photos.sortOrder), asc(photos.createdAt)),
    db
      .select({ placeId: placeTags.placeId, n: sql<number>`count(*)::int` })
      .from(placeTags)
      .innerJoin(tags, eq(tags.id, placeTags.tagId))
      .where(and(inArray(placeTags.placeId, ids), eq(tags.active, true)))
      .groupBy(placeTags.placeId),
  ]);
  const photosBy = Map.groupBy(photoRows, (p) => p.placeId);
  const tagCount = new Map(tagRows.map((t) => [t.placeId, t.n]));
  return rows.map(({ place, destinationSlug }) => {
    const input: ScoreInput = {
      description: place.description,
      tip: place.tip,
      photos: (photosBy.get(place.id) ?? []).map((p) => ({
        permitted: isSeoPermittedPhoto({ permission: p.permission, source: p.source, submittedByStaff: Boolean(p.staff), sourceUrl: p.sourceUrl, credit: p.credit }),
        caption: p.caption,
      })),
      address: place.address,
      lat: place.location.y,
      lng: place.location.x,
      hours: place.hours,
      hasNeighbourhood: Boolean(place.neighbourhoodId),
      hasCategory: Boolean(place.categoryId),
      tagCount: tagCount.get(place.id) ?? 0,
      ownerVerified: Boolean(place.ownerVerifiedAt),
      authorVerified: Boolean(place.verifiedAt),
    };
    const url = `/${destinationSlug}/${place.slug}`;
    return { placeId: place.id, input, url, published: Boolean(place.publishedAt), status: place.status, hash: hash({ v: SCORE_VERSION, input, url, status: place.status }) };
  });
}

// ---------------------------------------------------------------- pages

async function cityPlaces(tx: Tx, destinationId: string): Promise<PagePlace[]> {
  const rows = await tx
    .select({
      id: places.id,
      category: categories.slug,
      updatedAt: places.updatedAt,
      tip: places.tip,
      description: places.description,
      neighbourhoodId: neighbourhoods.id,
      neighbourhoodSlug: neighbourhoods.slug,
    })
    .from(places)
    .innerJoin(categories, eq(categories.id, places.categoryId))
    .leftJoin(neighbourhoods, eq(neighbourhoods.id, places.neighbourhoodId))
    .where(and(eq(places.destinationId, destinationId), eq(places.status, "approved")));
  if (!rows.length) return [];
  const tagRows = await tx
    .select({ placeId: placeTags.placeId, slug: tags.slug })
    .from(placeTags)
    .innerJoin(tags, eq(tags.id, placeTags.tagId))
    .where(and(inArray(placeTags.placeId, rows.map((r) => r.id)), eq(tags.active, true)));
  const tagsBy = Map.groupBy(tagRows, (t) => t.placeId);
  return rows.map((r) => ({
    id: r.id,
    category: r.category,
    tagSlugs: (tagsBy.get(r.id) ?? []).map((t) => t.slug),
    neighbourhood: r.neighbourhoodId && r.neighbourhoodSlug ? { id: r.neighbourhoodId, slug: r.neighbourhoodSlug } : null,
    updatedAt: r.updatedAt,
    hasNote: hasNote(r),
  }));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const samePage = (a: ComputedPage, b: { kind: string; neighbourhoodId: string | null; topic: string | null; placeCount: number; indexable: boolean; lastmod: Date }, members: string[]) =>
  a.kind === b.kind &&
  a.neighbourhoodId === b.neighbourhoodId &&
  a.topic === b.topic &&
  a.placeCount === b.placeCount &&
  a.indexable === b.indexable &&
  a.lastmod.getTime() === b.lastmod.getTime() &&
  JSON.stringify(a.placeIds) === JSON.stringify(members);

/** Brings one city's stored pages in line with its places. Returns the paths that changed. */
async function syncCity(tx: Tx, destinationId: string): Promise<string[]> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`seo:${destinationId}`}))`);
  const [dest] = await tx.select({ slug: destinations.slug, isActive: destinations.isActive }).from(destinations).where(eq(destinations.id, destinationId));
  const desired = dest?.isActive ? computeCityPages(dest.slug, await cityPlaces(tx, destinationId)) : [];
  const existing = await tx.select().from(seoPages).where(eq(seoPages.destinationId, destinationId));
  const memberRows = existing.length
    ? await tx.select().from(seoPagePlaces).where(inArray(seoPagePlaces.path, existing.map((e) => e.path)))
    : [];
  const membersOf = new Map<string, string[]>();
  for (const m of memberRows) (membersOf.get(m.path) ?? membersOf.set(m.path, []).get(m.path)!).push(m.placeId);
  for (const list of membersOf.values()) list.sort();

  const changed: string[] = [];
  const now = new Date();
  const wanted = new Set(desired.map((d) => d.path));
  for (const page of desired) {
    const before = existing.find((e) => e.path === page.path);
    if (before && samePage(page, before, membersOf.get(page.path) ?? [])) continue;
    changed.push(page.path);
    const values = {
      kind: page.kind,
      destinationId,
      neighbourhoodId: page.neighbourhoodId,
      topic: page.topic,
      placeCount: page.placeCount,
      indexable: page.indexable,
      lastmod: page.lastmod,
      updatedAt: now,
      notifyPending: true,
    };
    await tx.insert(seoPages).values({ path: page.path, ...values }).onConflictDoUpdate({ target: seoPages.path, set: values });
    await tx.delete(seoPagePlaces).where(eq(seoPagePlaces.path, page.path));
    await tx.insert(seoPagePlaces).values(page.placeIds.map((placeId) => ({ path: page.path, placeId })));
  }
  // Pages that lost every place: emptied now, announced, then deleted by notify().
  for (const gone of existing.filter((e) => !wanted.has(e.path) && e.placeCount > 0)) {
    changed.push(gone.path);
    await tx.delete(seoPagePlaces).where(eq(seoPagePlaces.path, gone.path));
    await tx.update(seoPages).set({ placeCount: 0, indexable: false, updatedAt: now, notifyPending: true }).where(eq(seoPages.path, gone.path));
  }
  return changed;
}

// ---------------------------------------------------------------- notify (outbox)

async function notify(deps: SeoJobDeps): Promise<{ notified: string[]; revalidated: RevalidateRequest | null; indexNow: boolean }> {
  const [pages, scores] = await Promise.all([
    db
      .select({ path: seoPages.path, destinationSlug: destinations.slug })
      .from(seoPages)
      .innerJoin(destinations, eq(destinations.id, seoPages.destinationId))
      .where(eq(seoPages.notifyPending, true)),
    db
      .select({ placeId: seoPlaceScores.placeId, slug: places.slug, destinationSlug: destinations.slug })
      .from(seoPlaceScores)
      .innerJoin(places, eq(places.id, seoPlaceScores.placeId))
      .innerJoin(destinations, eq(destinations.id, places.destinationId))
      .where(eq(seoPlaceScores.notifyPending, true)),
  ]);
  if (!pages.length && !scores.length) return { notified: [], revalidated: null, indexNow: false };

  const paths = [...new Set([...pages.map((p) => p.path), ...scores.map((s) => `/${s.destinationSlug}/${s.slug}`)])].sort();
  const cities = new Set([...pages.map((p) => p.destinationSlug), ...scores.map((s) => s.destinationSlug)]);
  const revalidated: RevalidateRequest = { tags: [SEO_TAG, ...[...cities].sort().map(destinationTag)], paths: [...paths, "/sitemap.xml"] };
  await deps.revalidate(revalidated);
  const indexNow = await pingIndexNow(paths.map(absoluteUrl), deps.fetch);

  await db.transaction(async (tx) => {
    if (pages.length) {
      const done = pages.map((p) => p.path);
      await tx.update(seoPages).set({ notifyPending: false }).where(inArray(seoPages.path, done));
      await tx.delete(seoPages).where(and(inArray(seoPages.path, done), eq(seoPages.placeCount, 0)));
    }
    if (scores.length) await tx.update(seoPlaceScores).set({ notifyPending: false }).where(inArray(seoPlaceScores.placeId, scores.map((s) => s.placeId)));
  });
  return { notified: paths, revalidated, indexNow };
}

// ---------------------------------------------------------------- run

export async function runSeoRefresh(input: SeoRefreshJob, deps: SeoJobDeps = defaultDeps): Promise<SeoRefreshResult> {
  const { destinationIds, placeIds } = await scope(input);
  const scoreRows = await loadScoreRows(placeIds);
  const known = scoreRows.length
    ? new Map((await db.select({ placeId: seoPlaceScores.placeId, inputHash: seoPlaceScores.inputHash }).from(seoPlaceScores).where(inArray(seoPlaceScores.placeId, scoreRows.map((r) => r.placeId)))).map((r) => [r.placeId, r.inputHash]))
    : new Map<string, string>();

  let changedPlaces = 0;
  const changedPages: string[] = [];
  await db.transaction(async (tx) => {
    for (const row of scoreRows) {
      if (known.get(row.placeId) === row.hash) continue;
      changedPlaces++;
      const { score, breakdown, missing } = scorePlace(row.input);
      // Announce the URL only for a place that has been public (a draft's URL was never live).
      const values = { score, breakdown, missing, inputHash: row.hash, computedAt: new Date(), notifyPending: row.published && row.status !== "merged" };
      await tx.insert(seoPlaceScores).values({ placeId: row.placeId, ...values }).onConflictDoUpdate({ target: seoPlaceScores.placeId, set: values });
    }
    for (const destinationId of destinationIds.sort()) changedPages.push(...(await syncCity(tx, destinationId)));
  });

  const sent = await notify(deps);
  if (changedPlaces || changedPages.length || sent.notified.length) {
    console.info(`[seo] refresh: ${changedPlaces} place score(s), ${changedPages.length} page(s) changed, ${sent.notified.length} URL(s) notified${sent.indexNow ? " (IndexNow)" : ""}`);
  }
  return { scored: scoreRows.length, changedPlaces, changedPages, ...sent };
}
