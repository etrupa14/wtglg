import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";

const { revalidateTag, cacheTag } = vi.hoisted(() => ({ revalidateTag: vi.fn(), cacheTag: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheTag, cacheLife: vi.fn() }));

import { db } from "@/db";
import { categories, destinations, photos, places, slugRedirects } from "@/db/schema";
import {
  PLACEHOLDER_PARAM,
  getDestination,
  getPlace,
  getPlaceRedirect,
  getPlacesByRefs,
  listCategories,
  listDestinationParams,
  listDestinations,
  listPlaceParams,
  listPlaces,
  listRecentPhotos,
  listTopPicks,
  revalidatePublicData,
} from ".";

/**
 * Own fixtures (unique slugs, removed afterwards) so the test does not depend on `npm run db:seed`;
 * CI runs unit tests before the database is migrated and seeded.
 */
const run = randomUUID().slice(0, 8);
const slug = (s: string) => `${s}-${run}`;
const S = { live: slug("live"), empty: slug("empty"), off: slug("off") };
let categoryId: string;
const destIds: string[] = [];

const place = (destinationId: string, over: Partial<typeof places.$inferInsert> & { slug: string; name: string }) => ({
  destinationId,
  categoryId,
  nameNormalized: over.name.toLowerCase(),
  location: { x: 126.1, y: 9.8 },
  status: "approved" as const,
  publishedAt: new Date(),
  ...over,
});

beforeAll(async () => {
  [{ id: categoryId }] = await db.insert(categories).values({ slug: slug("cat"), name: "Cat", plural: "Cats" }).returning({ id: categories.id });
  const dest = (s: string, isActive: boolean) => ({ slug: s, name: `Dest ${s}`, kind: "area" as const, province: "P", islandGroup: "Visayas" as const, center: { x: 126, y: 9.8 }, isActive });
  const rows = await db.insert(destinations).values([dest(S.live, true), dest(S.empty, true), dest(S.off, false)]).returning();
  destIds.push(...rows.map((r) => r.id));
  const id = (s: string) => rows.find((r) => r.slug === s)!.id;

  const inserted = await db
    .insert(places)
    .values([
      place(id(S.live), { slug: "visible", name: "Visible Place", isHiddenGem: true }),
      place(id(S.live), { slug: "no-photo", name: "No Photo Place" }),
      place(id(S.live), { slug: "pending-one", name: "Pending Place", status: "pending", publishedAt: null }),
      place(id(S.live), { slug: "merged-one", name: "Merged Place", status: "merged" }),
      place(id(S.live), { slug: "hidden-one", name: "Hidden Place", status: "hidden" }),
      place(id(S.off), { slug: "in-inactive", name: "In Inactive Destination" }),
      place(id(S.empty), { slug: "only-pending", name: "Only Pending", status: "pending", publishedAt: null }),
    ])
    .returning();
  const bySlug = (s: string) => inserted.find((p) => p.slug === s)!.id;
  const photo = (placeId: string, over: Partial<typeof photos.$inferInsert>) => ({ placeId, storageKey: `k-${randomUUID()}`, rightsConfirmedAt: new Date(), ...over });
  await db.insert(slugRedirects).values([
    { destinationId: id(S.live), oldSlug: "renamed-old", placeId: bySlug("no-photo") },
    { destinationId: id(S.live), oldSlug: "to-pending", placeId: bySlug("pending-one") },
    { destinationId: id(S.live), oldSlug: "to-inactive", placeId: bySlug("in-inactive") },
  ]);
  await db.insert(photos).values([
    photo(bySlug("visible"), { storageKey: "https://example.test/second.jpg", status: "approved", sortOrder: 1, width: 1000, height: 500, credit: "B (CC0)", sourceUrl: "https://example.test/page" }),
    photo(bySlug("visible"), { storageKey: "https://example.test/cover.jpg", status: "approved", isCover: true, sortOrder: 5, width: 1000, height: 750 }),
    photo(bySlug("visible"), { storageKey: "https://example.test/pending.jpg", status: "pending", sortOrder: 0 }),
    photo(bySlug("visible"), { storageKey: "https://example.test/rejected.jpg", status: "rejected", sortOrder: 0 }),
    photo(bySlug("pending-one"), { storageKey: "https://example.test/pending-place.jpg", status: "approved" }),
  ]);
});

afterAll(async () => {
  await db.delete(places).where(inArray(places.destinationId, destIds)); // cascades photos
  await db.delete(destinations).where(inArray(destinations.id, destIds));
  await db.delete(categories).where(eq(categories.id, categoryId));
});

describe("visitor data access (database)", () => {
  it("never returns places that are not approved", async () => {
    const names = (await listPlaces(S.live)).map((p) => p.slug).sort();
    expect(names).toEqual(["no-photo", "visible"]);
    for (const hidden of ["pending-one", "merged-one", "hidden-one"]) expect(await getPlace(S.live, hidden)).toBeNull();
    const all = await listPlaces();
    expect(all.some((p) => ["pending-one", "merged-one", "hidden-one", "in-inactive", "only-pending"].includes(p.slug) && p.destinationSlug.endsWith(run))).toBe(false);
  });

  it("lists only active destinations, including ones with no approved places yet", async () => {
    const list = await listDestinations();
    expect(list.filter((d) => !d.isActive), JSON.stringify(list.map((d) => [d.slug, d.isActive, d.placeCount]))).toEqual([]);
    const mine = list.filter((d) => d.slug.endsWith(run));
    expect(mine.map((d) => [d.slug, d.placeCount]).sort()).toEqual([[S.empty, 0], [S.live, 2]].sort());
    expect(await getDestination(S.off)).toBeNull(); // inactive
    expect(await getDestination(S.empty)).toMatchObject({ slug: S.empty, placeCount: 0 }); // active, only a pending place
    expect(await getDestination(S.live)).toMatchObject({ slug: S.live, center: { lat: 9.8, lng: 126 }, placeCount: 2 });
    expect(await listPlaces(S.off)).toEqual([]);
    expect(await getPlace(S.off, "in-inactive")).toBeNull();
  });

  it("only finds a place under its own destination", async () => {
    expect(await getPlace(S.live, "visible")).toMatchObject({ name: "Visible Place", destinationSlug: S.live });
    expect(await getPlace(S.empty, "visible")).toBeNull();
    expect(await getPlace("does-not-exist", "visible")).toBeNull();
  });

  it("maps a place to the shape the pages use: tags, location, category", async () => {
    const p = (await getPlace(S.live, "visible"))!;
    expect(p.tags).toEqual(["gem"]);
    expect(p.location).toEqual({ lat: 9.8, lng: 126.1 });
    expect(p.category).toBe(slug("cat"));
    expect(p.status).toBe("approved");
  });

  it("shows approved photos only, cover first, with ratio and attribution", async () => {
    const p = (await getPlace(S.live, "visible"))!;
    expect(p.photos.map((ph) => ph.src)).toEqual(["https://example.test/cover.jpg", "https://example.test/second.jpg"]);
    expect(p.photos.map((ph) => ph.ratio)).toEqual([0.75, 0.5]);
    expect(p.photos[1]).toMatchObject({ credit: "B (CC0)", sourceUrl: "https://example.test/page", status: "approved" });
    expect((await getPlace(S.live, "no-photo"))!.photos).toEqual([]);
  });

  it("resolves many place refs at once, in order, public places only", async () => {
    const refs = [
      { destinationSlug: S.live, slug: "no-photo" },
      { destinationSlug: S.live, slug: "visible" },
      { destinationSlug: S.live, slug: "pending-one" },
      { destinationSlug: S.off, slug: "in-inactive" },
      { destinationSlug: S.empty, slug: "visible" }, // right slug, wrong destination
      { destinationSlug: S.live, slug: "no-photo" }, // duplicate
      { destinationSlug: "nope", slug: "nope" },
    ];
    const found = await getPlacesByRefs(refs);
    expect(found.map((p) => p.slug)).toEqual(["no-photo", "visible"]);
    expect(found[1].photos.map((ph) => ph.src)).toEqual(["https://example.test/cover.jpg", "https://example.test/second.jpg"]);
    expect(await getPlacesByRefs([])).toEqual([]);
  });

  it("puts places with photos before places without", async () => {
    const list = await listPlaces(S.live);
    expect(list.map((p) => p.slug)).toEqual(["visible", "no-photo"]);
  });

  it("keeps slugs unique within a destination", async () => {
    const keys = (await listPlaces()).map((p) => `${p.destinationSlug}/${p.slug}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("serves top picks and recent photos from public data only", async () => {
    expect((await listTopPicks(1000)).filter((p) => p.destinationSlug === S.live).map((p) => p.slug)).toEqual(["visible"]);
    const recent = (await listRecentPhotos(1000)).filter((ph) => ph.place.destinationSlug === S.live);
    expect(recent.map((ph) => ph.src)).toEqual(["https://example.test/cover.jpg"]);
  });

  it("lists categories in order and tags cached reads for revalidation", async () => {
    expect((await listCategories()).some((c) => c.slug === slug("cat"))).toBe(true);
    await getPlace(S.live, "visible");
    expect(cacheTag).toHaveBeenCalledWith(`destination:${S.live}`);
    await listPlaces();
    expect(cacheTag).toHaveBeenCalledWith("places");
  });

  it("generates static params, with a placeholder only when there is nothing to prerender", async () => {
    expect(await listPlaceParams()).toContainEqual({ city: S.live, place: "visible" });
    expect(await listDestinationParams()).toContainEqual({ city: S.live });
    // Every param list is non-empty (Cache Components rejects an empty one) and the placeholder is never a real slug.
    expect((await listPlaceParams()).length).toBeGreaterThan(0);
    expect(PLACEHOLDER_PARAM).toBe("__placeholder__");
    expect(await getDestination(PLACEHOLDER_PARAM)).toBeNull();
    expect(await getPlace(PLACEHOLDER_PARAM, PLACEHOLDER_PARAM)).toBeNull();
  });

  it("resolves an old slug to the current place URL, only for published places", async () => {
    expect(await getPlaceRedirect(S.live, "renamed-old")).toEqual({ destinationSlug: S.live, slug: "no-photo" });
    expect(cacheTag).toHaveBeenCalledWith(`destination:${S.live}`);
    expect(await getPlaceRedirect(S.live, "unknown")).toBeNull();
    expect(await getPlaceRedirect(S.live, "to-pending")).toBeNull();
    expect(await getPlaceRedirect(S.live, "to-inactive")).toBeNull();
    expect(await getPlaceRedirect(S.empty, "renamed-old")).toBeNull();
  });

  it("revalidatePublicData expires the global tag and the given destinations", () => {
    revalidateTag.mockClear();
    revalidatePublicData([S.live, S.live, "other"]);
    expect(revalidateTag.mock.calls.map((c) => c[0]).sort()).toEqual(["categories", "destination:other", `destination:${S.live}`, "places"].sort());
    expect(revalidateTag).toHaveBeenCalledWith("places", { expire: 0 });
  });
});

describe("revalidatePublicData outside a request", () => {
  it("does not throw when Next has no cache to expire", () => {
    revalidateTag.mockImplementationOnce(() => {
      throw new Error("Invariant: static generation store missing");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => revalidatePublicData(["x"])).not.toThrow();
    expect(warn).toHaveBeenCalled();
    expect(revalidateTag.mock.calls.length).toBeGreaterThan(1); // the remaining tags are still attempted
    warn.mockRestore();
  });
});

describe("build without a usable database", () => {
  it("falls back to empty results only during `next build`; placeholders keep generateStaticParams non-empty", async () => {
    vi.resetModules();
    vi.doMock("@/db", () => {
      throw new Error("DATABASE_URL is not set");
    });
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const data = await import(".");
    expect(await data.listDestinations()).toEqual([]);
    expect(await data.getPlace("a", "b")).toBeNull();
    expect(await data.listPlaceParams()).toEqual([{ city: PLACEHOLDER_PARAM, place: PLACEHOLDER_PARAM }]);
    expect(await data.listDestinationParams()).toEqual([{ city: PLACEHOLDER_PARAM }]);
    expect(warn).toHaveBeenCalled();

    // At runtime the same failure must surface, not be cached as "no places".
    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    await expect(data.listDestinations()).rejects.toThrow();

    vi.unstubAllEnvs();
    vi.doUnmock("@/db");
    warn.mockRestore();
  });
});
