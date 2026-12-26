import { describe, expect, it } from "vitest";
import { CHAIN_TAG, INTENTS, MIN_INDEXABLE_PLACES, TOPICS, TOPIC_SLUGS, getTopic, groupWhatsNext, isIndexable, matchesTopic, topicIntro, topicsFor } from "./topics";

const food = (...tagSlugs: string[]) => ({ category: "food", tagSlugs });
const sports = (...tagSlugs: string[]) => ({ category: "sports", tagSlugs });

describe("topic registry", () => {
  it("has the agreed topics, each with page copy", () => {
    for (const slug of ["coffee", "cafes", "date-ideas", "food-trip", "street-food", "open-late", "basketball-courts", "badminton-courts", "gyms", "thrift-shops", "streetwear", "gigs", "where-to-go"]) {
      expect(TOPIC_SLUGS.has(slug), slug).toBe(true);
    }
    for (const t of TOPICS) {
      expect(t.label, t.slug).toBeTruthy();
      expect(t.title("Buting, Pasig"), t.slug).toMatch(/Buting, Pasig/);
      expect(t.heading("Pasig"), t.slug).toMatch(/Pasig/);
    }
  });

  it("never lets a chain into any topic", () => {
    for (const t of TOPICS) {
      expect(matchesTopic(t, food(CHAIN_TAG, "specialty-coffee", "date-night", "open-late", "street-food")), t.slug).toBe(false);
      expect(matchesTopic(t, sports(CHAIN_TAG, "basketball", "badminton", "weights-gym-floor")), t.slug).toBe(false);
    }
    expect(topicsFor(food(CHAIN_TAG, "specialty-coffee"))).toEqual([]);
  });

  it("matches by category and any of the topic's tags", () => {
    expect(matchesTopic(getTopic("coffee")!, food("pour-over"))).toBe(true);
    expect(matchesTopic(getTopic("coffee")!, food("street-food"))).toBe(false);
    expect(matchesTopic(getTopic("cafes")!, food("matcha-tea"))).toBe(true);
    expect(matchesTopic(getTopic("street-food")!, food("street-food"))).toBe(true);
    expect(matchesTopic(getTopic("basketball-courts")!, sports("basketball"))).toBe(true);
    expect(matchesTopic(getTopic("basketball-courts")!, food("basketball"))).toBe(false);
    expect(matchesTopic(getTopic("date-ideas")!, sports("date-night"))).toBe(true); // any category
    expect(matchesTopic(getTopic("where-to-go")!, { category: "clothing", tagSlugs: [] })).toBe(true);
    expect(matchesTopic(getTopic("thrift-shops")!, { category: "clothing", tagSlugs: ["thrift-ukay-ukay"] })).toBe(true);
    expect(matchesTopic(getTopic("gigs")!, { category: "events", tagSlugs: [] })).toBe(true);
  });

  it("home intents are Eat, Coffee, Date, Gig, Play, Shop", () => {
    expect(INTENTS.map((i) => i.label)).toEqual(["Eat", "Coffee", "Date", "Gig", "Play", "Shop"]);
    for (const i of INTENTS) expect(getTopic(i.topic), i.key).toBeTruthy();
  });
});

describe("indexable from 3 places", () => {
  it("is false below the minimum and true from it", () => {
    expect(MIN_INDEXABLE_PLACES).toBe(3);
    expect(isIndexable(0)).toBe(false);
    expect(isIndexable(2)).toBe(false);
    expect(isIndexable(3)).toBe(true);
  });
});

describe("What's next grouping", () => {
  it("puts each place in one group, skips empty groups and caps each group", () => {
    const c = (id: string, s: { category: string; tagSlugs: string[] }) => ({ item: id, subject: s });
    const groups = groupWhatsNext(
      [
        c("coffee1", food("specialty-coffee")),
        c("coffee2", food("espresso-bar")),
        c("chain", food(CHAIN_TAG, "specialty-coffee")),
        c("eat1", food()),
        c("court1", sports("basketball")),
        ...["a", "b", "c", "d", "e"].map((x) => c(`eat-${x}`, food("street-food"))),
      ],
      4,
    );
    const by = Object.fromEntries(groups.map((g) => [g.intent.key, g.items]));
    expect(by.coffee).toEqual(["coffee1", "coffee2"]); // coffee places aren't repeated under Eat
    expect(by.play).toEqual(["court1"]);
    expect(by.eat).toHaveLength(4);
    expect(by.gig).toBeUndefined();
    expect(by.shop).toBeUndefined();
    expect(groups.flatMap((g) => g.items)).not.toContain("chain");
  });
});

describe("intro copy", () => {
  it("is built from the real places", () => {
    const text = topicIntro(getTopic("coffee")!, { city: "Pasig", where: "Buting, Pasig", neighbourhood: "Buting", count: 3, names: ["Yohannes Cafe", "B", "C"], neighbourhoods: [], tags: ["pour-over / filter"] });
    expect(text).toMatch(/Yohannes Cafe/);
    expect(text).not.toMatch(/Philippines/);
  });

  it("varies the wording per topic, so pages in one city don't share sentences (same places, same data)", () => {
    const ctx = { city: "Pasig", where: "Pasig", count: 5, names: ["Yohannes Cafe", "Kape Dito", "Tasa"], neighbourhoods: ["Buting", "Kapitolyo"], tags: ["pour-over / filter", "date night"] };
    const sentences = (t: string) => t.split(/(?<=[.!?])\s+/);
    const intros = TOPICS.map((t) => topicIntro(t, ctx));
    // Every intro is stable: the same page always reads the same.
    expect(TOPICS.map((t) => topicIntro(t, ctx))).toEqual(intros);
    // Neighbouring topics that often list the same places never share a sentence.
    for (const [a, b] of [["coffee", "cafes"], ["food-trip", "street-food"], ["courts-and-gyms", "gyms"], ["clothing-shops", "streetwear"], ["date-ideas", "open-late"]]) {
      const sa = sentences(topicIntro(getTopic(a)!, ctx));
      const sb = sentences(topicIntro(getTopic(b)!, ctx));
      expect(sa.filter((x) => sb.includes(x)), `${a} vs ${b}`).toEqual([]);
    }
    // Facts only: the counts and names given, never a superlative.
    for (const text of intros) {
      expect(text).toMatch(/Yohannes Cafe/);
      expect(text).toMatch(/\b2 more\b|other 2|2 more/);
      expect(text).not.toMatch(/best|must-visit|ultimate|Philippines/i);
    }
  });

  it("adds one plain fact when the data has it: shared price, else how many list hours", () => {
    const base = { city: "Pasig", where: "Pasig", count: 3, names: ["A", "B", "C"], neighbourhoods: [], tags: [] };
    expect(topicIntro(getTopic("coffee")!, { ...base, prices: ["₱₱ Mid-range"] })).toMatch(/Price-wise, mostly ₱₱ Mid-range\./);
    expect(topicIntro(getTopic("coffee")!, { ...base, withHours: 2 })).toMatch(/2 of the 3 list their hours\./);
    expect(topicIntro(getTopic("coffee")!, { ...base, count: 1, names: ["A"], prices: ["₱"] })).not.toMatch(/Price-wise/);
  });
});
