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
export type TopicIconKey = "utensils" | "coffee" | "cup" | "heart" | "drumstick" | "moon" | "basketball" | "shuttlecock" | "dumbbell" | "recycle" | "shirt" | "mic" | "compass" | "store" | "volleyball" | "tennis" | "football" | "boxing" | "mountain" | "waves" | "footprints";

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
  /** Page and chip label: "Coffee shops", "Date ideas". */
  label: string;
  icon: TopicIconKey;
  rule: TopicRule;
  /** Page title before " — wtggrlg": "Coffee shops in Pasig". */
  title: (where: string) => string;
  /** H1. */
  heading: (where: string) => string;
  /** The opening line, in the voice, before the generated details. */
  lede: (c: TopicCopyContext) => string;
  /** What one place is on this page, singular and plural: "court" / "courts". Used in the generated intro. */
  noun: [string, string];
  /** What one place is called on cards and its own page when its tags fit ("Coffee shop"), instead of its broad category ("Food"). */
  kind?: string;
  /**
   * A narrower way in ("Quiet places"), after the main topics. When it lists exactly the places another page here already
   * lists, it stays out of search engines: one cafe with many tags must not become many copies of one page.
   */
  detail?: true;
};

const COFFEE_TAGS = ["specialty-coffee", "pour-over", "espresso-bar", "roasts-in-house", "single-origin", "local-beans", "matcha-tea"];
/** What structured data calls a café: the coffee tags, or a place that bakes its own. */
export const CAFE_TAGS = [...COFFEE_TAGS, "baked-in-house"];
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
    label: "Coffee shops",
    icon: "coffee",
    rule: { categories: ["food"], anyTags: COFFEE_TAGS },
    title: (w) => `Coffee shops in ${w}`,
    heading: (w) => `Where to have coffee in ${w}`,
    lede: (c) => `Coffee around ${c.where} for people who care how it's brewed. No lines for sugar.`,
    noun: ["coffee shop", "coffee shops"],
    kind: "Coffee shop",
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
    kind: "Street food",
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
  // Order matters: the first match names the place, and a topic's position picks its intro wording (it repeats every 5).
  {
    slug: "basketball-courts",
    label: "Basketball courts",
    icon: "basketball",
    rule: { categories: ["sports"], anyTags: ["basketball"] },
    title: (w) => `Basketball courts in ${w}`,
    heading: (w) => `Basketball courts in ${w}`,
    lede: (c) => `Courts around ${c.where} for a proper run.`,
    noun: ["court", "courts"],
    kind: "Basketball court",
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
    kind: "Badminton court",
  },
  {
    slug: "volleyball-courts",
    label: "Volleyball courts",
    icon: "volleyball",
    rule: { categories: ["sports"], anyTags: ["volleyball"] },
    title: (w) => `Volleyball courts in ${w}`,
    heading: (w) => `Where to play volleyball in ${w}`,
    lede: (c) => `Volleyball around ${c.where}. Bring your six, or come find them.`,
    noun: ["court", "courts"],
    kind: "Volleyball court",
  },
  {
    slug: "tennis-courts",
    label: "Tennis courts",
    icon: "tennis",
    rule: { categories: ["sports"], anyTags: ["tennis"] },
    title: (w) => `Tennis courts in ${w}`,
    heading: (w) => `Where to play tennis in ${w}`,
    lede: (c) => `Tennis around ${c.where}, for when you finally book that court.`,
    noun: ["court", "courts"],
    kind: "Tennis court",
  },
  {
    slug: "running-spots",
    label: "Running",
    icon: "footprints",
    rule: { categories: ["sports"], anyTags: ["running-track"] },
    title: (w) => `Running tracks in ${w}`,
    heading: (w) => `Where to run in ${w}`,
    lede: (c) => `Places to run around ${c.where}, away from the jeeps.`,
    noun: ["track", "tracks"],
    kind: "Running track",
  },
  {
    slug: "futsal-courts",
    label: "Futsal & football",
    icon: "football",
    rule: { categories: ["sports"], anyTags: ["futsal-football"] },
    title: (w) => `Futsal and football pitches in ${w}`,
    heading: (w) => `Where to play futsal and football in ${w}`,
    lede: (c) => `Futsal and football around ${c.where}. Shin guards on.`,
    noun: ["pitch", "pitches"],
    kind: "Futsal pitch",
  },
  {
    slug: "boxing-gyms",
    label: "Boxing & Muay Thai",
    icon: "boxing",
    rule: { categories: ["sports"], anyTags: ["boxing-muay-thai"] },
    title: (w) => `Boxing and Muay Thai gyms in ${w}`,
    heading: (w) => `Where to train boxing and Muay Thai in ${w}`,
    lede: (c) => `Boxing and Muay Thai around ${c.where}. Wraps on, ego off.`,
    noun: ["gym", "gyms"],
    kind: "Boxing gym",
  },
  {
    slug: "climbing-gyms",
    label: "Climbing",
    icon: "mountain",
    rule: { categories: ["sports"], anyTags: ["climbing"] },
    title: (w) => `Climbing gyms in ${w}`,
    heading: (w) => `Where to climb in ${w}`,
    lede: (c) => `Climbing around ${c.where}, no mountain needed.`,
    noun: ["wall", "walls"],
    kind: "Climbing gym",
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
    kind: "Gym",
  },
  {
    slug: "swimming-pools",
    label: "Swimming",
    icon: "waves",
    rule: { categories: ["sports"], anyTags: ["swimming"] },
    title: (w) => `Swimming pools in ${w}`,
    heading: (w) => `Where to swim in ${w}`,
    lede: (c) => `Pools around ${c.where} for actual laps.`,
    noun: ["pool", "pools"],
    kind: "Swimming pool",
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
    kind: "Thrift shop",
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
    kind: "Streetwear shop",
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
  // ---- details: every other tag people would look for. Always after the main topics.
  {
    slug: "work-and-study",
    label: "Work & study",
    icon: "coffee",
    rule: { anyTags: ["work-study"] },
    title: (w) => `Places to work or study in ${w}`,
    heading: (w) => `Where to work or study in ${w}`,
    lede: (c) => `Bring the laptop. These spots around ${c.where} won't rush you.`,
    noun: ["spot", "spots"],
    detail: true,
  },
  {
    slug: "barkada",
    label: "With the barkada",
    icon: "store",
    rule: { anyTags: ["barkada"] },
    title: (w) => `Places for the barkada in ${w}`,
    heading: (w) => `Where to go with the barkada in ${w}`,
    lede: (c) => `Room for the whole barkada around ${c.where}, even the late ones.`,
    noun: ["spot", "spots"],
    detail: true,
  },
  {
    slug: "with-kids",
    label: "With kids",
    icon: "heart",
    rule: { anyTags: ["family-with-kids"] },
    title: (w) => `Places to go with kids in ${w}`,
    heading: (w) => `Where to go with kids in ${w}`,
    lede: (c) => `Around ${c.where} with the little ones? They're welcome at these.`,
    noun: ["spot", "spots"],
    detail: true,
  },
  {
    slug: "pet-friendly",
    label: "Pet-friendly",
    icon: "heart",
    rule: { anyTags: ["pet-friendly"] },
    title: (w) => `Pet-friendly places in ${w}`,
    heading: (w) => `Where to go with your pet in ${w}`,
    lede: (c) => `Around ${c.where}, these let your dog come too. Ask first if yours is a big one.`,
    noun: ["spot", "spots"],
    detail: true,
  },
  {
    slug: "solo",
    label: "Going solo",
    icon: "compass",
    rule: { anyTags: ["solo"] },
    title: (w) => `Places to go solo in ${w}`,
    heading: (w) => `Where to go on your own in ${w}`,
    lede: (c) => `A table for one is normal at these spots around ${c.where}.`,
    noun: ["spot", "spots"],
    detail: true,
  },
  {
    slug: "quiet-places",
    label: "Quiet places",
    icon: "moon",
    rule: { anyTags: ["quiet"] },
    title: (w) => `Quiet places in ${w}`,
    heading: (w) => `Quiet places in ${w}`,
    lede: (c) => `Need to hear yourself think? Try these around ${c.where}.`,
    noun: ["quiet spot", "quiet spots"],
    detail: true,
  },
  {
    slug: "cozy-places",
    label: "Cozy places",
    icon: "heart",
    rule: { anyTags: ["cozy", "intimate"] },
    title: (w) => `Cozy places in ${w}`,
    heading: (w) => `Cozy places in ${w}`,
    lede: (c) => `Small rooms, soft light, good company around ${c.where}.`,
    noun: ["cozy spot", "cozy spots"],
    detail: true,
  },
  {
    slug: "lively-places",
    label: "Lively places",
    icon: "mic",
    rule: { anyTags: ["lively", "playful"] },
    title: (w) => `Lively places in ${w}`,
    heading: (w) => `Lively places in ${w}`,
    lede: (c) => `For when quiet isn't the plan around ${c.where}.`,
    noun: ["lively spot", "lively spots"],
    detail: true,
  },
  {
    slug: "photo-spots",
    label: "Photo spots",
    icon: "compass",
    rule: { anyTags: ["aesthetic"] },
    title: (w) => `Aesthetic places and photo spots in ${w}`,
    heading: (w) => `Good-looking places in ${w}`,
    lede: (c) => `Places around ${c.where} that look good before you add a filter.`,
    noun: ["photo spot", "photo spots"],
    detail: true,
  },
  {
    slug: "hole-in-the-wall",
    label: "Hole-in-the-wall",
    icon: "store",
    rule: { anyTags: ["hole-in-the-wall"] },
    title: (w) => `Hole-in-the-wall places in ${w}`,
    heading: (w) => `Hole-in-the-wall places in ${w}`,
    lede: (c) => `Easy to walk past around ${c.where}. Don't.`,
    noun: ["hole-in-the-wall", "holes-in-the-wall"],
    detail: true,
  },
  {
    slug: "local-favourites",
    label: "Local favourites",
    icon: "heart",
    rule: { anyTags: ["local-favourite"] },
    title: (w) => `Local favourites in ${w}`,
    heading: (w) => `Where locals go in ${w}`,
    lede: (c) => `The ones people around ${c.where} keep going back to.`,
    noun: ["local favourite", "local favourites"],
    detail: true,
  },
  {
    slug: "wheelchair-access",
    label: "Wheelchair access",
    icon: "compass",
    rule: { anyTags: ["wheelchair-access"] },
    title: (w) => `Wheelchair-accessible places in ${w}`,
    heading: (w) => `Where to go with a wheelchair in ${w}`,
    lede: (c) => `Spots around ${c.where} you can get into with a wheelchair. Call ahead if you need details.`,
    noun: ["spot", "spots"],
    detail: true,
  },
  {
    slug: "budget-eats",
    label: "Budget eats",
    icon: "utensils",
    rule: { categories: ["food"], anyTags: ["price-budget"] },
    title: (w) => `Cheap eats in ${w}`,
    heading: (w) => `Where to eat on a budget in ${w}`,
    lede: (c) => `Good food around ${c.where} that's easy on the wallet.`,
    noun: ["budget eat", "budget eats"],
    detail: true,
  },
  {
    slug: "fancy-dinners",
    label: "Fancy dinners",
    icon: "utensils",
    rule: { categories: ["food"], anyTags: ["price-splurge", "chef-driven"] },
    title: (w) => `Fancy dinners in ${w}`,
    heading: (w) => `Where to go for a fancy dinner in ${w}`,
    lede: (c) => `Payday around ${c.where}? Spend it here.`,
    noun: ["dinner spot", "dinner spots"],
    detail: true,
  },
  {
    slug: "bakeries",
    label: "Baked in-house",
    icon: "store",
    rule: { categories: ["food"], anyTags: ["baked-in-house"] },
    title: (w) => `Bakeries and fresh bakes in ${w}`,
    heading: (w) => `Where to get fresh bakes in ${w}`,
    lede: (c) => `They bake it themselves at these spots around ${c.where}.`,
    noun: ["bake stop", "bake stops"],
    detail: true,
  },
  {
    slug: "filipino-food",
    label: "Filipino food",
    icon: "utensils",
    rule: { categories: ["food"], anyTags: ["filipino-heritage", "regional-specialty"] },
    title: (w) => `Filipino food in ${w}`,
    heading: (w) => `Where to eat Filipino food in ${w}`,
    lede: (c) => `Filipino cooking around ${c.where}, done with care.`,
    noun: ["kitchen", "kitchens"],
    detail: true,
  },
  {
    slug: "home-cooking",
    label: "Family-run",
    icon: "utensils",
    rule: { categories: ["food"], anyTags: ["homegrown"] },
    title: (w) => `Family-run places to eat in ${w}`,
    heading: (w) => `Family-run places to eat in ${w}`,
    lede: (c) => `Family-run kitchens around ${c.where}, where the owner's probably in the back.`,
    noun: ["family-run spot", "family-run spots"],
    detail: true,
  },
  {
    slug: "healthy-food",
    label: "Fresh & vegetarian",
    icon: "utensils",
    rule: { categories: ["food"], anyTags: ["vegetarian-friendly", "farm-to-table"] },
    title: (w) => `Vegetarian-friendly places in ${w}`,
    heading: (w) => `Where to eat vegetarian in ${w}`,
    lede: (c) => `Vegetables get some respect at these places around ${c.where}.`,
    noun: ["place to eat", "places to eat"],
    detail: true,
  },
  {
    slug: "halal-food",
    label: "Halal food",
    icon: "utensils",
    rule: { categories: ["food"], anyTags: ["halal"] },
    title: (w) => `Halal food in ${w}`,
    heading: (w) => `Where to eat halal in ${w}`,
    lede: (c) => `Halal places to eat around ${c.where}.`,
    noun: ["halal spot", "halal spots"],
    detail: true,
  },
  {
    slug: "eat-all-you-can",
    label: "Eat-all-you-can",
    icon: "utensils",
    rule: { categories: ["food"], anyTags: ["eat-all-you-can"] },
    title: (w) => `Eat-all-you-can in ${w}`,
    heading: (w) => `Eat-all-you-can in ${w}`,
    lede: (c) => `Skip lunch first. Eat-all-you-can around ${c.where}.`,
    noun: ["eat-all-you-can", "eat-all-you-cans"],
    detail: true,
  },
  {
    slug: "bars",
    label: "Bars & drinks",
    icon: "cup",
    rule: { categories: ["food", "events"], anyTags: ["craft-cocktails", "craft-beer", "natural-wine", "speakeasy", "full-bar"] },
    title: (w) => `Bars in ${w}`,
    heading: (w) => `Where to get a drink in ${w}`,
    lede: (c) => `Drinks around ${c.where} made by people who care what's in the glass.`,
    noun: ["bar", "bars"],
    detail: true,
  },
  {
    slug: "rooftops",
    label: "Rooftops",
    icon: "moon",
    rule: { categories: ["food", "events"], anyTags: ["rooftop"] },
    title: (w) => `Rooftop places in ${w}`,
    heading: (w) => `Rooftops in ${w}`,
    lede: (c) => `Head up. Rooftops around ${c.where}.`,
    noun: ["rooftop", "rooftops"],
    detail: true,
  },
  {
    slug: "videoke",
    label: "Videoke",
    icon: "mic",
    rule: { categories: ["food", "events"], anyTags: ["videoke"] },
    title: (w) => `Videoke places in ${w}`,
    heading: (w) => `Where to sing videoke in ${w}`,
    lede: (c) => `Videoke around ${c.where}. Your song is in the book.`,
    noun: ["videoke spot", "videoke spots"],
    detail: true,
  },
  {
    slug: "live-music",
    label: "Live music",
    icon: "mic",
    rule: { anyTags: ["live-music", "indie-alternative", "rock-punk", "hip-hop-rap", "jazz", "electronic", "acoustic-opm"] },
    title: (w) => `Live music in ${w}`,
    heading: (w) => `Where to hear live music in ${w}`,
    lede: (c) => `Real instruments, real rooms, around ${c.where}.`,
    noun: ["music spot", "music spots"],
    detail: true,
  },
  {
    slug: "open-mic",
    label: "Open mic",
    icon: "mic",
    rule: { anyTags: ["open-mic"] },
    title: (w) => `Open mic nights in ${w}`,
    heading: (w) => `Where to find an open mic in ${w}`,
    lede: (c) => `Open mics around ${c.where}. Go watch, or go sign up.`,
    noun: ["open mic", "open mics"],
    detail: true,
  },
  {
    slug: "vintage-shops",
    label: "Vintage",
    icon: "recycle",
    rule: { categories: ["clothing"], anyTags: ["vintage"] },
    title: (w) => `Vintage shops in ${w}`,
    heading: (w) => `Where to shop vintage in ${w}`,
    lede: (c) => `Vintage around ${c.where}, already broken in for you.`,
    noun: ["vintage shop", "vintage shops"],
    detail: true,
  },
  {
    slug: "sneaker-shops",
    label: "Sneakers",
    icon: "shirt",
    rule: { categories: ["clothing"], anyTags: ["sneakers", "limited-drops"] },
    title: (w) => `Sneaker shops in ${w}`,
    heading: (w) => `Where to buy sneakers in ${w}`,
    lede: (c) => `Sneakers around ${c.where}, picked by people who wear them.`,
    noun: ["sneaker shop", "sneaker shops"],
    detail: true,
  },
  {
    slug: "local-brands",
    label: "Local brands",
    icon: "shirt",
    rule: { categories: ["clothing"], anyTags: ["local-brand"] },
    title: (w) => `Local clothing brands in ${w}`,
    heading: (w) => `Where to buy local brands in ${w}`,
    lede: (c) => `Clothes by local makers around ${c.where}.`,
    noun: ["local brand", "local brands"],
    detail: true,
  },
  {
    slug: "tailors",
    label: "Tailors",
    icon: "shirt",
    rule: { categories: ["clothing"], anyTags: ["tailor-made", "alterations"] },
    title: (w) => `Tailors in ${w}`,
    heading: (w) => `Where to get clothes made or fixed in ${w}`,
    lede: (c) => `Made or fixed to fit you, around ${c.where}.`,
    noun: ["tailor", "tailors"],
    detail: true,
  },
  {
    slug: "workwear",
    label: "Workwear",
    icon: "shirt",
    rule: { categories: ["clothing"], anyTags: ["workwear"] },
    title: (w) => `Workwear shops in ${w}`,
    heading: (w) => `Where to buy workwear in ${w}`,
    lede: (c) => `Workwear around ${c.where}, built to get dirty.`,
    noun: ["workwear shop", "workwear shops"],
    detail: true,
  },
  {
    slug: "plus-sizes",
    label: "Plus sizes",
    icon: "shirt",
    rule: { categories: ["clothing"], anyTags: ["plus-sizes"] },
    title: (w) => `Plus-size clothing shops in ${w}`,
    heading: (w) => `Where to shop plus sizes in ${w}`,
    lede: (c) => `Shops around ${c.where} that actually stock your size.`,
    noun: ["shop", "shops"],
    detail: true,
  },
];

/** Tags that are facts about a place, not a reason to look for one: shown on it, without a page of their own. */
export const FACT_TAGS: readonly string[] = [
  "parking", "aircon", "wifi", "power-outlets", "cash-only", "reservations", "price-mid", CHAIN_TAG,
  "indoor", "covered-outdoor", "lights-at-night", "hourly-court-rental", "walk-ins-welcome", "day-pass", "members-only", "coaches-trainers", "showers", "lockers", "equipment-rental",
  "fitting-room", "sells-online",
  "intimate-room", "standing-room", "seated", "cover-charge", "free-entry", "all-ages", "eighteen-plus", "gig-calendar-online",
];

/** Topics that were folded into another: the old URL redirects, and the slug stays reserved. */
export const TOPIC_REDIRECTS: Readonly<Record<string, string>> = { cafes: "coffee" };

export const TOPIC_SLUGS: ReadonlySet<string> = new Set([...TOPICS.map((t) => t.slug), ...Object.keys(TOPIC_REDIRECTS)]);

export function getTopic(slug: string): Topic | undefined {
  return TOPICS.find((t) => t.slug === slug);
}

/** The minimum a place needs for a topic rule: its category and its tag slugs. `text` (its description) only helps name it. */
export type TopicSubject = { category: string; tagSlugs: readonly string[]; text?: string };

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

/** Where a kind's own word ("badminton") first shows up in the text; Infinity when it doesn't. */
function firstMention(kind: string, text: string): number {
  const at = text.search(new RegExp(`\\b${kind.split(" ")[0]}`, "i"));
  return at < 0 ? Infinity : at;
}

/**
 * The most specific thing the place is, from its tags: the first topic with a `kind` it fits. A sports place with several
 * (basketball, badminton) is named after the one its description mentions first. Undefined = just its category.
 */
export function kindTopic(subject: TopicSubject): (Topic & { kind: string }) | undefined {
  const fits = TOPICS.filter((t): t is Topic & { kind: string } => t.kind !== undefined && matchesTopic(t, subject));
  if (subject.category !== "sports" || !subject.text) return fits[0];
  let best = fits[0];
  for (const t of fits.slice(1)) if (firstMention(t.kind, subject.text) < firstMention(best.kind, subject.text)) best = t;
  return best;
}

/** Which topic page each of the place's tags leads to ("espresso-bar" -> "coffee"). Tags without a page are left out. */
export function tagTopics(subject: TopicSubject): Record<string, string> {
  const fits = TOPICS.filter((t) => t.rule.anyTags && matchesTopic(t, subject));
  return Object.fromEntries(subject.tagSlugs.flatMap((tag) => fits.filter((t) => t.rule.anyTags!.includes(tag)).slice(0, 1).map((t) => [tag, t.slug])));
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

/**
 * Which topics may be indexed for the places of one city or neighbourhood: enough places with something to say, and for
 * `detail` topics, not the same list as a page before it. The job and the live pages both ask this.
 */
export function indexableTopics(places: { id: string; subject: TopicSubject; noted: boolean }[]): Set<string> {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const topic of TOPICS) {
    const ids = places.filter((p) => p.noted && matchesTopic(topic, p.subject)).map((p) => p.id).sort();
    const key = ids.join();
    if (isIndexable(ids.length) && !(topic.detail && seen.has(key))) out.add(topic.slug);
    seen.add(key);
  }
  return out;
}

/** Topic links for a list of chips: every main topic, then the fullest detail topics, `max` in all. */
export function topicLinks(topics: { topic: Topic; count: number }[], max = 10): { topic: Topic; count: number }[] {
  const live = topics.filter((t) => t.count > 0);
  const main = live.filter((t) => !t.topic.detail);
  const detail = live.filter((t) => t.topic.detail).sort((a, b) => b.count - a.count);
  return [...main, ...detail.slice(0, Math.max(0, max - main.length))];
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
    // The topic's position spreads neighbouring topics (eating, street food) over different wordings.
    const pool = rest > 0 ? NAMED_WITH_MORE : c.count === 1 ? NAMED_ONE : NAMED_ALL;
    parts.push(pool[(salt * 3 + pick(seed, 1, pool.length)) % pool.length](w));
  }
  if (!c.neighbourhood && c.neighbourhoods.length && c.count > 1) {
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
  const lead = named.length ? `${c.count > named.length ? `${named.join(", ")} and ${c.count - named.length} more` : list(named)}.` : "";
  return `${topic.lede(c)} ${lead}`.trim().slice(0, 300);
}
