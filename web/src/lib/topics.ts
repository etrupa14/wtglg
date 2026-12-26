/**
 * The intent/topic registry: one list that drives the home intent buttons, "What's next?" on a place page, the
 * intent results (/near?intent=) and the SEO landing pages (/<city>/<topic>, /<city>/<neighbourhood>/<topic>).
 *
 * A topic is a rule over a place's category and tag slugs. Every rule leaves out places tagged `chain`: this is a
 * brochure of places we like, not a directory. Pure and dependency-free, so client components, the job and tests
 * share it. Topic slugs are reserved in every city's URL space (see src/lib/slugs.ts).
 *
 * Copy follows the wtggrlg voice (.claude/skills/wtggrlg-voice): neighbourhood scale, specific, no hype, no chains by
 * name, never "the Philippines". Intros are templates filled with real data (place names, neighbourhoods, tags).
 */
import type { CategorySlug } from "./types";

/** Places with this tag never show in topic results, "What's next?" or SEO pages. */
export const CHAIN_TAG = "chain";

export type TopicRule = {
  /** The place's category must be one of these; absent = any category. */
  categories?: CategorySlug[];
  /** The place must have at least one of these tags; absent = no tag needed. */
  anyTags?: string[];
};

/** Icon keys rendered by components/TopicIcon.tsx (lucide). */
export type TopicIconKey = "utensils" | "coffee" | "cup" | "heart" | "drumstick" | "moon" | "basketball" | "shuttlecock" | "dumbbell" | "recycle" | "shirt" | "mic" | "compass" | "store";

/** What a landing page knows when it writes its intro. All of it comes from the database. */
export type TopicCopyContext = {
  /** "Pasig", or "Buting, Pasig" on a neighbourhood page. */
  where: string;
  city: string;
  neighbourhood?: string;
  count: number;
  /** Place names, newest first. */
  names: string[];
  /** Neighbourhoods the places are in, most common first (city pages only). */
  neighbourhoods: string[];
  /** Tag labels the places share, most common first (lowercase). */
  tags: string[];
  /** How many of the places list opening hours. */
  withHours?: number;
  /** Price tags the places share, most common first ("₱₱ Mid-range"). */
  prices?: string[];
};

export type Topic = {
  slug: string;
  /** Page and chip label: "Coffee", "Date ideas". */
  label: string;
  icon: TopicIconKey;
  rule: TopicRule;
  /** Page title before " — wtggrlg": "Coffee in Pasig". */
  title: (where: string) => string;
  /** H1. */
  heading: (where: string) => string;
  /** The opening line, in the voice, before the generated details. */
  lede: (c: TopicCopyContext) => string;
  /** What one place is on this page, singular and plural: "court" / "courts". Used in the generated intro. */
  noun: [string, string];
};

const COFFEE_TAGS = ["specialty-coffee", "pour-over", "espresso-bar", "roasts-in-house", "single-origin", "local-beans"];
const GYM_TAGS = ["weights-gym-floor", "functional-training", "boxing-muay-thai", "climbing"];

export const TOPICS: Topic[] = [
  {
    slug: "where-to-go",
    label: "Where to go",
    icon: "compass",
    rule: {},
    title: (w) => `Where to go in ${w}`,
    heading: (w) => `Where to go in ${w}`,
    lede: (c) => `A short list of spots around ${c.where} that we'd actually take you to.`,
    noun: ["spot", "spots"],
  },
  {
    slug: "coffee",
    label: "Coffee",
    icon: "coffee",
    rule: { categories: ["food"], anyTags: COFFEE_TAGS },
    title: (w) => `Coffee in ${w}`,
    heading: (w) => `Good coffee in ${w}`,
    lede: (c) => `Coffee around ${c.where} for people who care how it's brewed. No lines for sugar.`,
    noun: ["coffee spot", "coffee spots"],
  },
  {
    slug: "cafes",
    label: "Cafés",
    icon: "cup",
    rule: { categories: ["food"], anyTags: [...COFFEE_TAGS, "matcha-tea", "baked-in-house"] },
    title: (w) => `Cafés in ${w}`,
    heading: (w) => `Cafés in ${w}`,
    lede: (c) => `Cafés around ${c.where} worth sitting down in.`,
    noun: ["café", "cafés"],
  },
  {
    slug: "date-ideas",
    label: "Date ideas",
    icon: "heart",
    rule: { anyTags: ["date-night"] },
    title: (w) => `Date ideas in ${w}`,
    heading: (w) => `Date ideas in ${w}`,
    lede: (c) => `Taking someone out around ${c.where}? Start here.`,
    noun: ["date spot", "date spots"],
  },
  {
    slug: "food-trip",
    label: "Food trip",
    icon: "utensils",
    rule: { categories: ["food"] },
    title: (w) => `Food trip in ${w}`,
    heading: (w) => `Where to eat in ${w}`,
    lede: (c) => `Hungry around ${c.where}? These are the ones we keep going back to.`,
    noun: ["place to eat", "places to eat"],
  },
  {
    slug: "street-food",
    label: "Street food",
    icon: "drumstick",
    rule: { categories: ["food"], anyTags: ["street-food"] },
    title: (w) => `Street food in ${w}`,
    heading: (w) => `Street food in ${w}`,
    lede: (c) => `Street food around ${c.where}: cheap, fast, and the reason you came.`,
    noun: ["stall", "stalls"],
  },
  {
    slug: "open-late",
    label: "Open late",
    icon: "moon",
    rule: { anyTags: ["open-late"] },
    title: (w) => `Open late in ${w}`,
    heading: (w) => `Open late in ${w}`,
    lede: (c) => `Still up around ${c.where}? These stay open.`,
    noun: ["late one", "late ones"],
  },
  {
    slug: "courts-and-gyms",
    label: "Courts & gyms",
    icon: "dumbbell",
    rule: { categories: ["sports"] },
    title: (w) => `Courts and gyms in ${w}`,
    heading: (w) => `Where to play in ${w}`,
    lede: (c) => `Courts and gyms around ${c.where} where you can just show up and play.`,
    noun: ["place to play", "places to play"],
  },
  {
    slug: "basketball-courts",
    label: "Basketball courts",
    icon: "basketball",
    rule: { categories: ["sports"], anyTags: ["basketball"] },
    title: (w) => `Basketball courts in ${w}`,
    heading: (w) => `Basketball courts in ${w}`,
    lede: (c) => `Courts around ${c.where} for a proper run.`,
    noun: ["court", "courts"],
  },
  {
    slug: "badminton-courts",
    label: "Badminton courts",
    icon: "shuttlecock",
    rule: { categories: ["sports"], anyTags: ["badminton"] },
    title: (w) => `Badminton courts in ${w}`,
    heading: (w) => `Badminton courts in ${w}`,
    lede: (c) => `Badminton around ${c.where}. Bring your own shuttles, just in case.`,
    noun: ["court", "courts"],
  },
  {
    slug: "gyms",
    label: "Gyms",
    icon: "dumbbell",
    rule: { categories: ["sports"], anyTags: GYM_TAGS },
    title: (w) => `Gyms in ${w}`,
    heading: (w) => `Gyms in ${w}`,
    lede: (c) => `Gyms around ${c.where} where people actually train.`,
    noun: ["gym", "gyms"],
  },
  {
    slug: "clothing-shops",
    label: "Clothing shops",
    icon: "store",
    rule: { categories: ["clothing"] },
    title: (w) => `Clothing shops in ${w}`,
    heading: (w) => `Where to shop in ${w}`,
    lede: (c) => `Shops around ${c.where} with something you won't see on everyone else.`,
    noun: ["shop", "shops"],
  },
  {
    slug: "thrift-shops",
    label: "Thrift shops",
    icon: "recycle",
    rule: { categories: ["clothing"], anyTags: ["thrift-ukay-ukay"] },
    title: (w) => `Thrift shops and ukay-ukay in ${w}`,
    heading: (w) => `Thrift and ukay in ${w}`,
    lede: (c) => `Ukay and thrift around ${c.where}. Go early, dig deep.`,
    noun: ["ukay", "ukays"],
  },
  {
    slug: "streetwear",
    label: "Streetwear",
    icon: "shirt",
    rule: { categories: ["clothing"], anyTags: ["streetwear"] },
    title: (w) => `Streetwear in ${w}`,
    heading: (w) => `Streetwear in ${w}`,
    lede: (c) => `Streetwear around ${c.where}, from people who wear it.`,
    noun: ["shop", "shops"],
  },
  {
    slug: "gigs",
    label: "Gigs",
    icon: "mic",
    rule: { categories: ["events"] },
    title: (w) => `Gigs and live music in ${w}`,
    heading: (w) => `Where to catch a gig in ${w}`,
    lede: (c) => `Rooms around ${c.where} where the music comes first.`,
    noun: ["room", "rooms"],
  },
];

export const TOPIC_SLUGS: ReadonlySet<string> = new Set(TOPICS.map((t) => t.slug));

export function getTopic(slug: string): Topic | undefined {
  return TOPICS.find((t) => t.slug === slug);
}

/** The minimum a place needs for a topic rule: its category and its tag slugs. */
export type TopicSubject = { category: string; tagSlugs: readonly string[] };

export function isChain(subject: Pick<TopicSubject, "tagSlugs">): boolean {
  return subject.tagSlugs.includes(CHAIN_TAG);
}

/** Does the place qualify for the topic? Chains never do. */
export function matchesTopic(topic: Pick<Topic, "rule">, subject: TopicSubject): boolean {
  if (isChain(subject)) return false;
  const { categories, anyTags } = topic.rule;
  if (categories && !categories.includes(subject.category as CategorySlug)) return false;
  if (anyTags && !anyTags.some((t) => subject.tagSlugs.includes(t))) return false;
  return true;
}

/** Topic slugs the place qualifies for, in registry order. */
export function topicsFor(subject: TopicSubject): string[] {
  return TOPICS.filter((t) => matchesTopic(t, subject)).map((t) => t.slug);
}

// ---------------------------------------------------------------- intents (home buttons, "What's next?")

export type Intent = {
  key: string;
  /** Button label on home. */
  label: string;
  /** Group heading in "What's next?". */
  nextLabel: string;
  topic: string;
  icon: TopicIconKey;
};

/** Home buttons, in order: Eat · Coffee · Date · Gig · Play · Shop. */
export const INTENTS: Intent[] = [
  { key: "eat", label: "Eat", nextLabel: "Eat after", topic: "food-trip", icon: "utensils" },
  { key: "coffee", label: "Coffee", nextLabel: "Coffee nearby", topic: "coffee", icon: "coffee" },
  { key: "date", label: "Date", nextLabel: "Take a date", topic: "date-ideas", icon: "heart" },
  { key: "gig", label: "Gig", nextLabel: "Catch a gig", topic: "gigs", icon: "mic" },
  { key: "play", label: "Play", nextLabel: "Play", topic: "courts-and-gyms", icon: "dumbbell" },
  { key: "shop", label: "Shop", nextLabel: "Shop", topic: "clothing-shops", icon: "store" },
];

export function getIntent(key: string | null | undefined): Intent | undefined {
  return key ? INTENTS.find((i) => i.key === key) : undefined;
}

/**
 * "What's next?" groups, in display order. A place shows once, in the first group (by `claimOrder`) it fits: a café
 * goes under "Coffee nearby", not also under "Eat after". "Take a date" isn't a next step (you're already out).
 */
export const NEXT_GROUPS: Intent[] = INTENTS.filter((i) => i.key !== "date");
const CLAIM_ORDER = ["coffee", "gig", "play", "shop", "eat"];

export type NextCandidate<T> = { item: T; subject: TopicSubject };

/** Splits nearby places (already sorted by distance) into "What's next?" groups: no chains, no empty groups, `cap` each. */
export function groupWhatsNext<T>(candidates: NextCandidate<T>[], cap = 4): { intent: Intent; items: T[] }[] {
  const byKey = new Map<string, T[]>();
  const claimers = CLAIM_ORDER.map((k) => NEXT_GROUPS.find((g) => g.key === k)!);
  for (const { item, subject } of candidates) {
    for (const group of claimers) {
      const topic = getTopic(group.topic)!;
      if (!matchesTopic(topic, subject)) continue;
      const list = byKey.get(group.key) ?? [];
      if (list.length < cap) list.push(item);
      byKey.set(group.key, list);
      break;
    }
  }
  return NEXT_GROUPS.map((intent) => ({ intent, items: byKey.get(intent.key) ?? [] })).filter((g) => g.items.length > 0);
}

// ---------------------------------------------------------------- landing page copy

/** Indexable from this many qualifying approved places. Fewer: noindex, left out of the sitemap; none: 404. */
export const MIN_INDEXABLE_PLACES = 3;

export function isIndexable(count: number): boolean {
  return count >= MIN_INDEXABLE_PLACES;
}

const list = (items: string[]) => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/** A small stable hash, so the same page always picks the same wording. */
function pick(seed: string, salt: number, size: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> 0) % size;
}

type Words = { named: string; first: string; rest: number; more: string; count: number };

/** Ways to name the first places, when there are more below. */
const NAMED_WITH_MORE: ((w: Words) => string)[] = [
  (w) => `Start with ${w.named}, then ${w.rest} more ${w.more} below.`,
  (w) => `${w.named} come first; ${w.rest} more ${w.more} follow.`,
  (w) => `Our list opens with ${w.named}, plus ${w.rest} more.`,
  (w) => `We'd send you to ${w.named} first, and ${w.rest} more ${w.more} after that.`,
  (w) => `${w.named} lead the list, with ${w.rest} more ${w.more} under them.`,
  (w) => `Begin at ${w.named}; the other ${w.rest} ${w.more} are below.`,
  (w) => `First on the list: ${w.named}. Then ${w.rest} more.`,
  (w) => `Try ${w.named} before the other ${w.rest} ${w.more}.`,
];
/** Ways to name all of them (two or three). */
const NAMED_ALL: ((w: Words) => string)[] = [
  (w) => `Right now that's ${w.named}.`,
  (w) => `So far: ${w.named}.`,
  (w) => `The list is short for now: ${w.named}.`,
  (w) => `For now it's ${w.named}.`,
  (w) => `That's ${w.named}, for now.`,
];
const NAMED_ONE: ((w: Words) => string)[] = [
  (w) => `For now it's just ${w.first}, and it's a good one.`,
  (w) => `Just ${w.first} so far, and it's worth it.`,
  (w) => `One so far: ${w.first}.`,
];
const HOODS: ((h: string) => string)[] = [
  (h) => `Mostly around ${h}.`,
  (h) => `You'll find them around ${h}.`,
  (h) => `Most sit in ${h}.`,
  (h) => `They cluster around ${h}.`,
  (h) => `Head to ${h} for most of them.`,
];
const TAGS: ((t: string) => string)[] = [
  (t) => `Expect ${t}.`,
  (t) => `Think ${t}.`,
  (t) => `Common thread: ${t}.`,
  (t) => `What they share: ${t}.`,
  (t) => `Look for ${t}.`,
];

/**
 * The intro paragraph of a landing page: the topic's lede, then a sentence naming real places, one about where they
 * are, one about what they share and, when we know it, one plain fact (price or hours). All of it comes from the
 * database; the wording is picked per topic and place (stable, no AI), so two pages in one city don't share sentences.
 */
export function topicIntro(topic: Topic, c: TopicCopyContext): string {
  const salt = Math.max(0, TOPICS.findIndex((t) => t.slug === topic.slug));
  // The place sets the starting wording; the topic's position moves each topic to a different one from there.
  const seed = c.where;
  const parts = [topic.lede(c)];
  const named = c.names.slice(0, 3);
  const rest = c.count - named.length;
  if (named.length) {
    const w: Words = { named: list(named), first: named[0], rest, more: rest === 1 ? topic.noun[0] : topic.noun[1], count: c.count };
    // The topic's position spreads neighbouring topics (coffee, cafés) over different wordings.
    const pool = rest > 0 ? NAMED_WITH_MORE : c.count === 1 ? NAMED_ONE : NAMED_ALL;
    parts.push(pool[(salt * 3 + pick(seed, 1, pool.length)) % pool.length](w));
  }
  if (!c.neighbourhood && c.neighbourhoods.length) {
    parts.push(HOODS[(salt + pick(seed, 2, HOODS.length)) % HOODS.length](list(c.neighbourhoods.slice(0, 3))));
  }
  if (c.tags.length) parts.push(TAGS[(salt * 2 + pick(seed, 3, TAGS.length)) % TAGS.length](list(c.tags.slice(0, 3))));
  if (c.prices?.length && c.count > 1) parts.push(`Price-wise, mostly ${c.prices[0]}.`);
  else if (c.withHours && c.count > 1 && c.withHours < c.count) parts.push(`${c.withHours} of the ${c.count} list their hours.`);
  return parts.join(" ");
}

/** Meta description: short, specific, in the voice. */
export function topicDescription(topic: Topic, c: TopicCopyContext): string {
  const named = c.names.slice(0, 2);
  const lead = named.length ? `${list(named)}${c.count > named.length ? ` and ${c.count - named.length} more` : ""}.` : "";
  return `${topic.lede(c)} ${lead}`.trim().slice(0, 300);
}
