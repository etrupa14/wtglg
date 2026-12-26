import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { categories, destinations, neighbourhoods, placeTags, places, seoPagePlaces, seoPages, seoPlaceScores, tags } from "@/db/schema";
import { runSeoRefresh, type SeoJobDeps } from "./job";

/**
 * The SEO job against the local database, with revalidation and IndexNow's fetch injected. A throwaway city with
 * three coffee places (one more is a chain) is scored, paged, re-run (no-op), changed, and emptied.
 */
const run = randomUUID().slice(0, 8);
const citySlug = `seo-job-${run}`;
let cityId = "";
const ids: string[] = [];

const deps = () => {
  const d = { revalidate: vi.fn(async () => {}), fetch: vi.fn(async () => new Response(null, { status: 200 })) };
  return d as typeof d & SeoJobDeps;
};

async function addPlace(name: string, tagSlugs: string[], over: Partial<typeof places.$inferInsert> = {}) {
  const [food] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, "food"));
  const [p] = await db
    .insert(places)
    .values({ slug: name.toLowerCase().replace(/\W+/g, "-"), destinationId: cityId, categoryId: food.id, name, nameNormalized: name.toLowerCase(), location: { x: 121.06, y: 14.55 }, status: "approved", publishedAt: new Date(), ...over })
    .returning({ id: places.id });
  const tagRows = await db.select({ id: tags.id }).from(tags).where(inArray(tags.slug, tagSlugs));
  if (tagRows.length) await db.insert(placeTags).values(tagRows.map((t) => ({ placeId: p.id, tagId: t.id })));
  ids.push(p.id);
  return p.id;
}

beforeAll(async () => {
  const [c] = await db
    .insert(destinations)
    .values({ slug: citySlug, name: "Seo Job City", kind: "city", province: "Metro Manila", islandGroup: "Luzon", center: { x: 121.06, y: 14.55 }, isActive: true })
    .returning({ id: destinations.id });
  cityId = c.id;
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  if (ids.length) await db.delete(places).where(inArray(places.id, ids)); // scores and page members cascade
  await db.delete(destinations).where(eq(destinations.id, cityId)); // pages and neighbourhoods cascade
});

describe("SEO refresh job", () => {
  it("scores places, stores pages (indexable from 3, chains left out), revalidates, and is a no-op when re-run", async () => {
    vi.stubEnv("INDEXNOW_KEY", "");
    const [hood] = await db.insert(neighbourhoods).values({ destinationId: cityId, name: "Buting", slug: "buting" }).returning();
    await addPlace(`Cup One ${run}`, ["specialty-coffee"], { neighbourhoodId: hood.id, description: "A quiet room with good pour-over.", address: "1 Street" });
    await addPlace(`Cup Two ${run}`, ["specialty-coffee"], { neighbourhoodId: hood.id, tip: "Go before 9." });
    await addPlace(`Cup Three ${run}`, ["specialty-coffee"], { description: "Small bar. Good beans." });
    await addPlace(`Big Chain ${run}`, ["specialty-coffee", "chain"]);

    const d = deps();
    const first = await runSeoRefresh({ destinationIds: [cityId] }, d);
    expect(first.scored).toBe(4); // backfill: every unscored place in the city
    const scores = await db.select().from(seoPlaceScores).where(inArray(seoPlaceScores.placeId, ids));
    expect(scores).toHaveLength(4);
    expect(scores.every((s) => s.score >= 0 && s.score <= 100 && Array.isArray(s.missing))).toBe(true);

    const pages = await db.select().from(seoPages).where(eq(seoPages.destinationId, cityId));
    const by = Object.fromEntries(pages.map((p) => [p.path, p]));
    expect(by[`/${citySlug}/coffee`]).toMatchObject({ placeCount: 3, indexable: true, kind: "topic", notifyPending: false });
    expect(by[`/${citySlug}/buting`]).toMatchObject({ placeCount: 2, indexable: false, kind: "neighbourhood" });
    const members = await db.select().from(seoPagePlaces).where(eq(seoPagePlaces.path, `/${citySlug}/coffee`));
    expect(members.map((m) => m.placeId).sort()).toEqual(ids.slice(0, 3).sort());

    expect(d.revalidate).toHaveBeenCalledTimes(1);
    const req = d.revalidate.mock.calls[0][0 as never] as unknown as { tags: string[]; paths: string[] };
    expect(req.tags).toEqual(expect.arrayContaining(["seo", `destination:${citySlug}`]));
    expect(req.paths).toEqual(expect.arrayContaining([`/${citySlug}/coffee`, `/${citySlug}/buting`, "/sitemap.xml", `/${citySlug}/cup-one-${run}`]));
    expect(first.indexNow).toBe(false);
    expect(d.fetch).not.toHaveBeenCalled(); // no INDEXNOW_KEY: no ping

    const again = deps();
    const second = await runSeoRefresh({ destinationIds: [cityId], placeIds: ids }, again);
    expect(second).toMatchObject({ changedPlaces: 0, changedPages: [], notified: [] });
    expect(again.revalidate).not.toHaveBeenCalled();
  });

  it("pings IndexNow only when the key is set, with the changed URLs", async () => {
    vi.stubEnv("INDEXNOW_KEY", "seo-job-test-key-123");
    vi.stubEnv("APP_URL", "https://wtggrlg.test");
    await db.update(places).set({ status: "hidden", updatedAt: new Date() }).where(eq(places.id, ids[2]));
    const d = deps();
    const r = await runSeoRefresh({ placeIds: [ids[2]] }, d);
    expect(r.changedPages).toContain(`/${citySlug}/coffee`);
    const [coffee] = await db.select().from(seoPages).where(eq(seoPages.path, `/${citySlug}/coffee`));
    expect(coffee).toMatchObject({ placeCount: 2, indexable: false });
    expect(d.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = d.fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.indexnow.org/indexnow");
    expect(JSON.parse(String(init.body)).urlList).toContain(`https://wtggrlg.test/${citySlug}/coffee`);
    expect(r.indexNow).toBe(true);
  });

  it("is safe to retry: a failed notification keeps the outbox, and the next run sends it", async () => {
    vi.stubEnv("INDEXNOW_KEY", "");
    await db.update(places).set({ status: "approved", updatedAt: new Date() }).where(eq(places.id, ids[2]));
    const failing = { revalidate: vi.fn(async () => { throw new Error("server down"); }), fetch: vi.fn() } as unknown as SeoJobDeps;
    await expect(runSeoRefresh({ placeIds: [ids[2]] }, failing)).rejects.toThrow("server down");
    const [pending] = await db.select().from(seoPages).where(eq(seoPages.path, `/${citySlug}/coffee`));
    expect(pending).toMatchObject({ placeCount: 3, indexable: true, notifyPending: true });

    const d = deps();
    const retry = await runSeoRefresh({ placeIds: [ids[2]] }, d);
    expect(retry.changedPages).toEqual([]); // the data was already saved
    expect(retry.notified).toContain(`/${citySlug}/coffee`);
    expect(d.revalidate).toHaveBeenCalledTimes(1);
    const [done] = await db.select().from(seoPages).where(eq(seoPages.path, `/${citySlug}/coffee`));
    expect(done.notifyPending).toBe(false);
  });

  it("counts only places with a 'why we like it' line (tip or description) toward indexability", async () => {
    vi.stubEnv("INDEXNOW_KEY", "");
    // Cup Two loses its tip and has no description: still listed, no longer counted.
    await db.update(places).set({ tip: null, description: "", updatedAt: new Date() }).where(eq(places.id, ids[1]));
    const r = await runSeoRefresh({ placeIds: [ids[1]] }, deps());
    expect(r.changedPages).toContain(`/${citySlug}/coffee`);
    const [coffee] = await db.select().from(seoPages).where(eq(seoPages.path, `/${citySlug}/coffee`));
    expect(coffee).toMatchObject({ placeCount: 3, indexable: false });
    const members = await db.select().from(seoPagePlaces).where(eq(seoPagePlaces.path, `/${citySlug}/coffee`));
    expect(members.map((m) => m.placeId)).toContain(ids[1]);

    // A description alone is enough again.
    await db.update(places).set({ description: "Pour-over bar by the church. Quiet mornings.", updatedAt: new Date() }).where(eq(places.id, ids[1]));
    await runSeoRefresh({ placeIds: [ids[1]] }, deps());
    const [back] = await db.select().from(seoPages).where(eq(seoPages.path, `/${citySlug}/coffee`));
    expect(back).toMatchObject({ placeCount: 3, indexable: true });
  });

  it("announces a page that lost its places, then deletes it", async () => {
    vi.stubEnv("INDEXNOW_KEY", "");
    await db.update(places).set({ status: "hidden", updatedAt: new Date() }).where(and(inArray(places.id, ids), eq(places.destinationId, cityId)));
    const d = deps();
    const r = await runSeoRefresh({ placeIds: ids }, d);
    expect(r.notified).toEqual(expect.arrayContaining([`/${citySlug}/coffee`, `/${citySlug}/buting`]));
    expect(await db.select().from(seoPages).where(eq(seoPages.destinationId, cityId))).toEqual([]);
  });
});
