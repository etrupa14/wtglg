import "server-only";
import { and, asc, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { destinations, neighbourhoods, places, seoPagePlaces, seoPages, seoPlaceScores, type SeoScoreItem } from "@/db/schema";
import { MIN_INDEXABLE_PLACES, getTopic } from "@/lib/topics";

/** For the admin SEO page and score chips. Reads what the SEO job stored; never computes. */

export type SeoPageRow = {
  path: string;
  kind: string;
  city: string;
  label: string;
  placeCount: number;
  /** Members with a "why we like it" line (tip or description): what counts toward the 3 a page needs. */
  notedCount: number;
  indexable: boolean;
  lastmod: Date;
};
export type SeoScoreRow = { placeId: string; name: string; city: string; citySlug: string; slug: string; status: string; score: number; breakdown: SeoScoreItem[]; missing: string[]; computedAt: Date };

export async function listSeoPages(destinationIds?: string[]): Promise<SeoPageRow[]> {
  const rows = await db
    .select({ p: seoPages, city: destinations.name, hood: neighbourhoods.name })
    .from(seoPages)
    .innerJoin(destinations, eq(destinations.id, seoPages.destinationId))
    .leftJoin(neighbourhoods, eq(neighbourhoods.id, seoPages.neighbourhoodId))
    .where(and(gt(seoPages.placeCount, 0), destinationIds ? inArray(seoPages.destinationId, destinationIds) : undefined))
    .orderBy(desc(seoPages.indexable), desc(seoPages.placeCount), asc(seoPages.path));
  // Same rule as src/lib/seo/note.ts (tip, else description), in SQL.
  const noted = rows.length
    ? await db
        .select({ path: seoPagePlaces.path, n: sql<number>`count(*) filter (where btrim(coalesce(${places.tip}, '')) <> '' or btrim(${places.description}) <> '')::int` })
        .from(seoPagePlaces)
        .innerJoin(places, eq(places.id, seoPagePlaces.placeId))
        .where(inArray(seoPagePlaces.path, rows.map((r) => r.p.path)))
        .groupBy(seoPagePlaces.path)
    : [];
  const notedBy = new Map(noted.map((r) => [r.path, r.n]));
  return rows.map(({ p, city, hood }) => {
    const topic = p.topic ? getTopic(p.topic) : undefined;
    const where = hood ? `${hood}, ${city}` : city;
    return { path: p.path, kind: p.kind, city, label: topic && p.topic !== "where-to-go" ? `${topic.label} in ${where}` : `Where to go in ${where}`, placeCount: p.placeCount, notedCount: notedBy.get(p.path) ?? 0, indexable: p.indexable, lastmod: p.lastmod };
  });
}

export async function listSeoScores(destinationIds?: string[]): Promise<SeoScoreRow[]> {
  const rows = await db
    .select({ s: seoPlaceScores, name: places.name, slug: places.slug, status: places.status, city: destinations.name, citySlug: destinations.slug })
    .from(seoPlaceScores)
    .innerJoin(places, eq(places.id, seoPlaceScores.placeId))
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .where(and(ne(places.status, "merged"), destinationIds ? inArray(places.destinationId, destinationIds) : undefined))
    .orderBy(asc(seoPlaceScores.score), asc(places.name));
  return rows.map(({ s, ...r }) => ({ placeId: s.placeId, ...r, score: s.score, breakdown: s.breakdown, missing: s.missing, computedAt: s.computedAt }));
}

/** placeId → score, for the admin list's chips. */
export async function seoScoresFor(placeIds: string[]): Promise<Map<string, number>> {
  if (!placeIds.length) return new Map();
  const rows = await db.select({ id: seoPlaceScores.placeId, score: seoPlaceScores.score }).from(seoPlaceScores).where(inArray(seoPlaceScores.placeId, placeIds));
  return new Map(rows.map((r) => [r.id, r.score]));
}

export async function seoScoreFor(placeId: string): Promise<{ score: number; missing: string[]; breakdown: SeoScoreItem[] } | null> {
  const [row] = await db.select().from(seoPlaceScores).where(eq(seoPlaceScores.placeId, placeId));
  return row ? { score: row.score, missing: row.missing, breakdown: row.breakdown } : null;
}

export { MIN_INDEXABLE_PLACES };
