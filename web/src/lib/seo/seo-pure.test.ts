import { describe, expect, it, vi } from "vitest";
import type { Place } from "../types";
import { pingIndexNow } from "./indexnow";
import { computeCityPages, type PagePlace } from "./pages";
import { firstSentence, hasNote, whyWeLikeIt } from "./note";
import { isSeoPermittedPhoto, type PhotoRightsInput } from "./photo-rights";
import { SCORE_FACTORS, descriptionPoints, scorePlace, scoreTone, type ScoreInput } from "./score";
import { MAX_CHIPS, buildStory, storyFacts } from "./story";
import { getTopic } from "../topics";
import { breadcrumbJsonLd, businessType, itemListJsonLd, permittedCover, placeJsonLd, serializeJsonLd } from "./structured-data";

const label = (slug: string) => ({ slug, label: slug, group: "g", icon: null }) as unknown as Place["labels"][number];
const basePlace = (over: Partial<Place> = {}): Place => ({
  id: "p1", slug: "yohannes-cafe", destinationSlug: "pasig", name: "Yohannes Cafe", category: "food", tags: [], labels: [label("specialty-coffee")],
  status: "approved", location: { lat: 14.55, lng: 121.06 }, neighbourhood: { name: "Buting", slug: "buting" }, area: "", address: "1 Street",
  description: "Good coffee.", photos: [], ...over,
});

describe("score", () => {
  const full: ScoreInput = {
    description: "A small room on the corner of Buting that roasts its own beans every Tuesday. The pour-over is the reason to come, and it is quiet before ten in the morning on weekdays.",
    tip: "Go early", photos: [{ permitted: true, caption: "The bar" }, { permitted: true, caption: "" }, { permitted: true, caption: "" }],
    address: "1 Street", lat: 14.5, lng: 121, hours: "8-5", hasNeighbourhood: true, hasCategory: true, tagCount: 5, ownerVerified: true, authorVerified: true,
  };
  it("factors add up to 100 and a complete place scores 100 with nothing missing", () => {
    expect(SCORE_FACTORS.reduce((s, f) => s + f.max, 0)).toBe(100);
    expect(scorePlace(full)).toMatchObject({ score: 100, missing: [] });
  });
  it("rebalanced: the 'why we like it' note is worth 15, the description 15, photos 17 in all", () => {
    const max = Object.fromEntries(SCORE_FACTORS.map((f) => [f.key, f.max]));
    expect(max).toEqual({
      tip: 15, description: 15, cover: 10, cover_alt: 3, photos: 4, address: 8, pin: 5, hours: 8, neighbourhood: 8, category: 3, tags: 8, owner_verified: 7, author_verified: 6,
    });
    expect(scorePlace({ ...full, tip: "" }).score).toBe(85);
  });
  it("description quality counts: two real sentences beat one long one; short ones get a little", () => {
    expect(descriptionPoints(full.description)).toBe(15);
    expect(descriptionPoints("x".repeat(200))).toBe(11);
    expect(descriptionPoints("y".repeat(80))).toBe(6);
    expect(descriptionPoints("Nice.")).toBe(0);
  });
  it("puts the note and the description first in the tips, whatever else is missing", () => {
    const r = scorePlace({ ...full, tip: null, description: "", photos: [{ permitted: false, caption: "Facebook" }], ownerVerified: false, address: "" });
    expect(r.missing[0]).toMatch(/why we like it.*this is what ranks/i);
    expect(r.missing[1]).toMatch(/description/i);
    expect(r.missing.slice(2).join(" ")).toMatch(/main photo/); // then the biggest gain: the cover (10)
    expect(r.missing[2]).toMatch(/main photo/);
  });
  it("lists what's missing and counts photos we may not use as nothing", () => {
    const r = scorePlace({ ...full, photos: [{ permitted: false, caption: "Facebook" }], ownerVerified: false });
    expect(r.score).toBe(100 - 10 - 3 - 4 - 7);
    expect(r.breakdown.find((b) => b.key === "cover")).toMatchObject({ points: 0, max: 10 });
    expect(r.missing.some((m) => /Owner verified/.test(m))).toBe(true);
  });
  it("partial credit for few tags", () => {
    expect(scorePlace({ ...full, tagCount: 1 }).breakdown.find((b) => b.key === "tags")?.points).toBe(4);
  });
  it("tones", () => {
    expect([scoreTone(85), scoreTone(60), scoreTone(10)]).toEqual(["good", "ok", "low"]);
  });
});

describe("photo rights for SEO", () => {
  const photo = (over: Partial<PhotoRightsInput>): PhotoRightsInput => ({ permission: null, source: null, submittedByStaff: true, sourceUrl: null, credit: "", ...over });

  it("own_photo and owner_sent are allowed, with or without a credit, link or grant", () => {
    expect(isSeoPermittedPhoto(photo({ source: "own_photo", credit: "wtggrlg" }))).toBe(true);
    expect(isSeoPermittedPhoto(photo({ source: "owner_sent", credit: "Yohannes Cafe", submittedByStaff: false }))).toBe(true);
    expect(isSeoPermittedPhoto(photo({ source: "owner_sent", sourceUrl: "https://example.com/post" }))).toBe(true);
  });

  it("facebook, instagram, threads and website are not allowed until the business consents", () => {
    for (const source of ["facebook", "instagram", "threads", "website"] as const) {
      expect(isSeoPermittedPhoto(photo({ source, credit: "Yohannes Cafe on Instagram" })), source).toBe(false);
      // Even a bare staff upload (the old rule would have allowed it) stays out.
      expect(isSeoPermittedPhoto(photo({ source })), source).toBe(false);
      expect(isSeoPermittedPhoto(photo({ source, permission: "uploader_rights" })), source).toBe(false);
      expect(isSeoPermittedPhoto(photo({ source, permission: "own_photo" })), source).toBe(false);
      expect(isSeoPermittedPhoto(photo({ source, permission: "licensed" })), source).toBe(false);
      // The owner OK'd it through "Ask the business".
      expect(isSeoPermittedPhoto(photo({ source, permission: "business_consent" })), source).toBe(true);
    }
  });

  it("no source keeps the old rule: a grant, or our own staff photo with no credit and no link", () => {
    expect(isSeoPermittedPhoto(photo({ permission: "business_consent", submittedByStaff: false, credit: "Owner" }))).toBe(true);
    expect(isSeoPermittedPhoto(photo({ permission: "licensed", submittedByStaff: false, credit: "CC BY" }))).toBe(true);
    expect(isSeoPermittedPhoto(photo({}))).toBe(true);
    expect(isSeoPermittedPhoto(photo({ credit: "Facebook Page" }))).toBe(false);
    expect(isSeoPermittedPhoto(photo({ sourceUrl: "https://fb.com/x" }))).toBe(false);
    expect(isSeoPermittedPhoto(photo({ permission: "uploader_rights", submittedByStaff: false }))).toBe(false);
  });
});

describe("landing pages per city", () => {
  const at = new Date("2026-12-01T00:00:00Z");
  const p = (id: string, category: string, tagSlugs: string[], hood: string | null = null, d = at, hasNote = true): PagePlace => ({ id, category, tagSlugs, neighbourhood: hood ? { id: `n-${hood}`, slug: hood } : null, updatedAt: d, hasNote });
  it("makes topic, neighbourhood and neighbourhood-topic pages; chains don't count; indexable from 3", () => {
    const pages = computeCityPages("pasig", [
      p("a", "food", ["specialty-coffee"], "buting"),
      p("b", "food", ["pour-over"], "buting", new Date("2026-12-20T00:00:00Z")),
      p("c", "food", ["espresso-bar"], "kapitolyo"),
      p("d", "food", ["chain", "specialty-coffee"], "buting"),
    ]);
    const by = Object.fromEntries(pages.map((x) => [x.path, x]));
    expect(by["/pasig/coffee"]).toMatchObject({ placeCount: 3, indexable: true, kind: "topic" });
    expect(by["/pasig/coffee"].placeIds).not.toContain("d");
    expect(by["/pasig/buting"]).toMatchObject({ placeCount: 2, indexable: false, kind: "neighbourhood", topic: null });
    expect(by["/pasig/buting/coffee"]).toMatchObject({ placeCount: 2, kind: "neighbourhood_topic" });
    expect(by["/pasig/buting/where-to-go"]).toBeUndefined();
    expect(by["/pasig/buting"].lastmod.toISOString()).toBe("2026-12-20T00:00:00.000Z");
    expect(by["/pasig/gigs"]).toBeUndefined(); // empty pages don't exist
    expect(by["/pasig/where-to-go"]).toBeUndefined(); // that's /pasig
  });

  it("counts only places with a 'why we like it' line toward indexability; the others stay members", () => {
    const pages = computeCityPages("pasig", [
      p("a", "food", ["date-night"], null, at, true),
      p("b", "food", ["date-night"], null, at, true),
      p("c", "food", ["date-night"], null, at, false),
      p("d", "food", ["date-night"], null, at, false),
    ]);
    const dates = pages.find((x) => x.path === "/pasig/date-ideas")!;
    expect(dates).toMatchObject({ placeCount: 4, indexable: false });
    expect(dates.placeIds).toEqual(["a", "b", "c", "d"]);
    const three = computeCityPages("pasig", [p("a", "food", ["date-night"]), p("b", "food", ["date-night"]), p("c", "food", ["date-night"]), p("d", "food", ["date-night"], null, at, false)]);
    expect(three.find((x) => x.path === "/pasig/date-ideas")).toMatchObject({ placeCount: 4, indexable: true });
  });
});

describe("why we like it", () => {
  it("is the tip, else the description's first sentence, else nothing", () => {
    expect(whyWeLikeIt({ tip: "  Go before 9.  ", description: "Long text. More." })).toBe("Go before 9.");
    expect(whyWeLikeIt({ tip: "", description: "Roasts in-house on Tuesdays. Pour-over done right." })).toBe("Roasts in-house on Tuesdays.");
    expect(whyWeLikeIt({ tip: null, description: "   " })).toBeNull();
    expect(hasNote({ tip: null, description: "" })).toBe(false);
    expect(hasNote({ description: "One line" })).toBe(true);
  });
  it("doesn't cut at decimals or lowercase abbreviations, and clips very long sentences", () => {
    expect(firstSentence("Rated 4.5 by nobody, we just like it. Next.")).toBe("Rated 4.5 by nobody, we just like it.");
    expect(firstSentence(`${"word ".repeat(80)}end.`).length).toBeLessThanOrEqual(220);
    expect(firstSentence(`${"word ".repeat(80)}end.`).endsWith("…")).toBe(true);
  });
});

describe("story list", () => {
  const coffee = getTopic("coffee")!;
  const lbl = (slug: string, over: Partial<Place["labels"][number]> = {}) => ({ slug, label: slug, icon: null, group: "g", groupSlug: "g", single: false, scoped: false, ...over });
  const photos = [{ id: "ph", src: "https://cdn.test/a.webp", tone: "blue" as const, ratio: 1, caption: "", credit: "", status: "approved" as const, permitted: true }];

  it("lists only places with a note, in order, with no photos; the rest go to 'Also around here'", () => {
    const story = buildStory(
      [
        basePlace({ id: "a", name: "A", tip: "Go early.", photos }),
        basePlace({ id: "b", name: "B", description: "", tip: undefined, photos }),
        basePlace({ id: "c", name: "C", description: "Quiet room. Good beans.", photos }),
      ],
      coffee,
    );
    expect(story.entries.map((e) => [e.place.id, e.why])).toEqual([["a", "Go early."], ["c", "Quiet room."]]);
    expect(story.others.map((p) => p.id)).toEqual(["b"]);
    expect([...story.entries.map((e) => e.place), ...story.others].every((p) => p.photos.length === 0)).toBe(true);
  });

  it("facts: the topic's tags first, at most 3 chips, the price apart, hours when set", () => {
    const place = basePlace({
      labels: [lbl("quiet"), lbl("wifi"), lbl("date-night"), lbl("pour-over"), lbl("price-mid", { label: "₱₱ Mid-range", single: true })],
      hours: "7am–6pm",
    });
    const facts = storyFacts(place, coffee);
    expect(facts.chips.map((c) => c.slug)).toEqual(["pour-over", "quiet", "wifi"]);
    expect(facts.chips).toHaveLength(MAX_CHIPS);
    expect(facts.price?.label).toBe("₱₱ Mid-range");
    expect(facts.hours).toBe("7am–6pm");
    expect(storyFacts(basePlace({ labels: [] }), coffee)).toEqual({ chips: [], price: null, hours: null });
  });
});

describe("JSON-LD", () => {
  it("place: LocalBusiness subtype, neighbourhood in the locality, PH, and images only when permitted", () => {
    const withPhotos = basePlace({
      photos: [
        { id: "x", src: "https://cdn.test/fb.webp", tone: "blue", ratio: 1, caption: "", credit: "Facebook Page", status: "approved", permitted: false },
        { id: "y", src: "https://cdn.test/ours.webp", tone: "blue", ratio: 1, caption: "", credit: "", status: "approved", permitted: true },
      ],
    });
    const ld = placeJsonLd(withPhotos, { name: "Pasig", slug: "pasig", province: "Metro Manila" }, "https://wtggrlg.test/pasig/yohannes-cafe");
    expect(ld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "CafeOrCoffeeShop",
      name: "Yohannes Cafe",
      address: { "@type": "PostalAddress", addressLocality: "Buting, Pasig", addressRegion: "Metro Manila", addressCountry: "PH", streetAddress: "1 Street" },
      geo: { "@type": "GeoCoordinates", latitude: 14.55, longitude: 121.06 },
      image: ["https://cdn.test/ours.webp"],
    });
    expect(permittedCover(withPhotos)?.id).toBe("y");
    expect(placeJsonLd(basePlace(), { name: "Pasig", slug: "pasig", province: "Metro Manila" }, "u")).not.toHaveProperty("image");
  });
  it("picks subtypes by category and tags", () => {
    expect(businessType(basePlace({ labels: [] }))).toBe("Restaurant");
    expect(businessType(basePlace({ category: "sports", labels: [label("weights-gym-floor")] }))).toBe("ExerciseGym");
    expect(businessType(basePlace({ category: "sports", labels: [label("basketball")] }))).toBe("SportsActivityLocation");
    expect(businessType(basePlace({ category: "clothing", labels: [] }))).toBe("ClothingStore");
    expect(businessType(basePlace({ category: "events", labels: [] }))).toBe("MusicVenue");
  });
  it("breadcrumbs and item lists are numbered from 1, and serialisation can't close the script tag", () => {
    expect(breadcrumbJsonLd([{ name: "Pasig", url: "https://x/pasig" }, { name: "Buting", url: "https://x/pasig/buting" }])).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [{ "@type": "ListItem", position: 1, name: "Pasig", item: "https://x/pasig" }, { position: 2, name: "Buting" }],
    });
    expect(itemListJsonLd("Coffee in Pasig", "https://x/pasig/coffee", [{ name: "A", url: "https://x/a" }])).toMatchObject({ "@type": "ItemList", numberOfItems: 1, itemListElement: [{ position: 1, url: "https://x/a" }] });
    expect(serializeJsonLd({ name: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});

describe("landing JSON-LD", () => {
  it("the ItemList has each place's position, name and url, and never an image", () => {
    const ld = itemListJsonLd("Coffee in Pasig", "https://x/pasig/coffee", [
      { name: "A", url: "https://x/pasig/a" },
      { name: "B", url: "https://x/pasig/b", image: "https://cdn.test/b.webp" } as { name: string; url: string },
    ]);
    expect(ld.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, url: "https://x/pasig/a", name: "A" },
      { "@type": "ListItem", position: 2, url: "https://x/pasig/b", name: "B" },
    ]);
    expect(JSON.stringify(ld)).not.toMatch(/image/);
  });
});

describe("IndexNow", () => {
  it("does nothing without a key, and posts the URLs with the key file when set", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubEnv("INDEXNOW_KEY", "");
    expect(await pingIndexNow(["https://x/a"], fetchImpl)).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    vi.stubEnv("INDEXNOW_KEY", "test-key-12345678");
    vi.stubEnv("APP_URL", "https://wtggrlg.test");
    expect(await pingIndexNow(["https://wtggrlg.test/pasig/coffee"], fetchImpl)).toBe(true);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ key: "test-key-12345678", keyLocation: "https://wtggrlg.test/indexnow-key.txt", urlList: ["https://wtggrlg.test/pasig/coffee"] });
    vi.unstubAllEnvs();
  });
});
