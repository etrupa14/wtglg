import { describe, expect, it } from "vitest";
import { tagGroups } from "../../scripts/reference-data";
import { CHAIN_TAG, FACT_TAGS, INTENTS, MIN_INDEXABLE_PLACES, TOPICS, TOPIC_SLUGS, getTopic, groupWhatsNext, indexableTopics, isIndexable, kindTopic, matchesTopic, tagTopics, topicDescription, topicIntro, topicLinks, topicsFor } from "./topics";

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

  it("says what a place is from its tags, most specific first, and nothing when they don't say", () => {
    expect(kindTopic(food("date-night", "espresso-bar", "matcha-tea"))).toMatchObject({ slug: "coffee", kind: "Coffee shop" });
    expect(kindTopic(food("matcha-tea"))?.kind).toBe("Coffee shop");
    expect(kindTopic(sports("basketball"))?.kind).toBe("Basketball court");
    expect(kindTopic(food("date-night"))).toBeUndefined();
    // Several sports: the description says which one it is known for, whatever order the tags are in.
    const courts = sports("basketball", "badminton", "volleyball");
    expect(kindTopic({ ...courts, text: "Your next Badminton spot. There's basketball too." })?.kind).toBe("Badminton court");
    expect(kindTopic({ ...courts, text: "Great parking." })?.kind).toBe("Basketball court");
    expect(kindTopic({ ...sports("basketball"), text: "Badminton next door." })?.kind).toBe("Basketball court");
    expect(kindTopic(food(CHAIN_TAG, "specialty-coffee"))).toBeUndefined();
  });

  it("has a page for every sport we tag", () => {
    for (const [tag, slug] of [["basketball", "basketball-courts"], ["badminton", "badminton-courts"], ["volleyball", "volleyball-courts"], ["tennis", "tennis-courts"], ["futsal-football", "futsal-courts"], ["boxing-muay-thai", "boxing-gyms"], ["climbing", "climbing-gyms"], ["swimming", "swimming-pools"], ["running-track", "running-spots"], ["functional-training", "gyms"], ["weights-gym-floor", "gyms"]]) {
      expect(tagTopics(sports(tag))[tag], tag).toBe(slug);
      expect(kindTopic(sports(tag))?.slug, tag).toBe(slug);
    }
  });

  it("leads each tag to the page it belongs on, and only where the place is listed", () => {
    expect(tagTopics(food("espresso-bar", "matcha-tea", "date-night", "wifi", "quiet"))).toEqual({ quiet: "quiet-places", "espresso-bar": "coffee", "matcha-tea": "coffee", "date-night": "date-ideas" });
    expect(tagTopics(food(CHAIN_TAG, "espresso-bar"))).toEqual({});
  });

  it("matches by category and any of the topic's tags", () => {
    expect(matchesTopic(getTopic("coffee")!, food("pour-over"))).toBe(true);
    expect(matchesTopic(getTopic("coffee")!, food("street-food"))).toBe(false);
    expect(matchesTopic(getTopic("coffee")!, food("matcha-tea"))).toBe(true);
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

describe("every tag", () => {
  it("has a page, or is listed as a plain fact", () => {
    const all = tagGroups.flatMap((g) => g.tags.map((t) => t.slug));
    const onPages = new Set(TOPICS.flatMap((t) => t.rule.anyTags ?? []));
    expect([...onPages, ...FACT_TAGS].filter((t) => !all.includes(t))).toEqual([]);
    expect(FACT_TAGS.filter((t) => onPages.has(t))).toEqual([]);
    expect(all.filter((t) => !onPages.has(t) && !FACT_TAGS.includes(t))).toEqual([]);
  });

  it("has unique slugs, titles and headings, and details come last", () => {
    for (const key of [(t: (typeof TOPICS)[number]) => t.slug, (t: (typeof TOPICS)[number]) => t.title("X"), (t: (typeof TOPICS)[number]) => t.heading("X")]) expect(new Set(TOPICS.map(key)).size).toBe(TOPICS.length);
    expect(TOPICS.slice(TOPICS.findIndex((t) => t.detail)).every((t) => t.detail)).toBe(true);
  });
});

describe("no copies of one page", () => {
  const place = (id: string, ...tags: string[]) => ({ id, subject: food(...tags), noted: true });
  it("keeps a detail page out of search when another page lists the same places", () => {
    const three = [place("a", "pour-over", "quiet", "solo"), place("b", "pour-over", "quiet", "solo"), place("c", "pour-over", "quiet", "solo")];
    const same = indexableTopics(three);
    expect([...same]).toEqual(["where-to-go", "coffee", "food-trip"]);
    const more = indexableTopics([...three, place("d", "quiet")]);
    expect(more.has("quiet-places")).toBe(false); // same as "where to go"
    expect(more.has("solo")).toBe(false); // same as coffee
    expect(indexableTopics([...three, place("d", "solo"), place("e")]).has("solo")).toBe(true);
  });

  it("shows main topics first and keeps the list of links short", () => {
    const links = topicLinks(TOPICS.map((topic) => ({ topic, count: topic.slug === "solo" ? 9 : 2 })).filter((t) => t.topic.detail || t.topic.slug === "coffee"), 4);
    expect(links.map((l) => l.topic.slug).slice(0, 2)).toEqual(["coffee", "solo"]);
    expect(links).toHaveLength(4);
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
    for (const [a, b] of [["food-trip", "street-food"], ["courts-and-gyms", "gyms"], ["courts-and-gyms", "volleyball-courts"], ["courts-and-gyms", "tennis-courts"], ["courts-and-gyms", "futsal-courts"], ["gyms", "boxing-gyms"], ["gyms", "climbing-gyms"], ["clothing-shops", "streetwear"], ["date-ideas", "open-late"]]) {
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

describe("topicDescription", () => {
  it("joins the names and the rest with one 'and'", () => {
    const describe = (names: string[], count: number) =>
      topicDescription(getTopic("coffee")!, { where: "Pasig", names, count, neighbourhoods: [], tags: [] } as unknown as Parameters<typeof topicDescription>[1]);
    expect(describe(["A", "B", "C"], 3)).toMatch(/ A, B and 1 more\.$/);
    expect(describe(["A", "B"], 2)).toMatch(/ A and B\.$/);
    expect(describe(["A"], 1)).toMatch(/ A\.$/);
  });
});
