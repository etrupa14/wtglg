/**
 * Reference data every environment needs: the destinations, the place categories and the place tags.
 * Loaded by `npm run db:seed` (production-safe, insert-only). Imports are type-only or tiny so the
 * migrate image can run the seed without the rest of the app.
 *
 * Destinations (decision 2026-12-26): cities only, Luzon (incl. Metro Manila) and Visayas only, the 25
 * densest first. Density = PSA 2020 Census population / PSA land area, as published by PhilAtlas;
 * centre = PhilAtlas "city center" coordinates. Order = density rank (seeded as sort_order 1..25).
 * Sources, conflicts and the full method: docs/domains/cities/reference-data.md.
 */
import type { Destination } from "../src/lib/types";

export { categories } from "../src/lib/categories";

type City = Pick<Destination, "slug" | "name" | "province" | "islandGroup" | "tagline"> & { lat: number; lng: number };

// prettier-ignore
const cities: City[] = [
  //                                                                                                                       pop 2020 / km² = density
  { slug: "manila", name: "Manila", province: "Metro Manila", islandGroup: "Luzon", lat: 14.5906, lng: 120.9799, tagline: "Capital of the Philippines" }, // 1,846,513 / 24.98 = 73,920
  { slug: "mandaluyong", name: "Mandaluyong", province: "Metro Manila", islandGroup: "Luzon", lat: 14.5774, lng: 121.0334, tagline: "Metro Manila" }, // 425,758 / 9.29 = 45,830
  { slug: "pasay", name: "Pasay", province: "Metro Manila", islandGroup: "Luzon", lat: 14.5437, lng: 120.9954, tagline: "Metro Manila" }, // 440,656 / 13.97 = 31,543
  { slug: "caloocan", name: "Caloocan", province: "Metro Manila", islandGroup: "Luzon", lat: 14.6571, lng: 120.9841, tagline: "Metro Manila" }, // 1,661,584 / 55.80 = 29,777
  { slug: "makati", name: "Makati", province: "Metro Manila", islandGroup: "Luzon", lat: 14.5568, lng: 121.0235, tagline: "Metro Manila" }, // 629,616 / 21.57 = 29,189
  { slug: "navotas", name: "Navotas", province: "Metro Manila", islandGroup: "Luzon", lat: 14.6569, lng: 120.9478, tagline: "Metro Manila" }, // 247,543 / 8.94 = 27,689
  { slug: "malabon", name: "Malabon", province: "Metro Manila", islandGroup: "Luzon", lat: 14.6752, lng: 120.9573, tagline: "Metro Manila" }, // 380,522 / 15.71 = 24,222
  { slug: "san-juan", name: "San Juan", province: "Metro Manila", islandGroup: "Luzon", lat: 14.6047, lng: 121.0299, tagline: "Metro Manila" }, // 126,347 / 5.95 = 21,235
  { slug: "marikina", name: "Marikina", province: "Metro Manila", islandGroup: "Luzon", lat: 14.6331, lng: 121.0993, tagline: "Metro Manila" }, // 456,059 / 21.52 = 21,192
  { slug: "taguig", name: "Taguig", province: "Metro Manila", islandGroup: "Luzon", lat: 14.5266, lng: 121.0744, tagline: "Metro Manila" }, // 886,722 / 45.21 = 19,613
  { slug: "las-pinas", name: "Las Piñas", province: "Metro Manila", islandGroup: "Luzon", lat: 14.4806, lng: 120.9819, tagline: "Metro Manila" }, // 606,293 / 32.69 = 18,547
  { slug: "quezon-city", name: "Quezon City", province: "Metro Manila", islandGroup: "Luzon", lat: 14.6509, lng: 121.0486, tagline: "Metro Manila" }, // 2,960,048 / 171.71 = 17,239
  { slug: "pasig", name: "Pasig", province: "Metro Manila", islandGroup: "Luzon", lat: 14.5605, lng: 121.0767, tagline: "Metro Manila" }, // 803,159 / 48.46 = 16,574
  { slug: "valenzuela", name: "Valenzuela", province: "Metro Manila", islandGroup: "Luzon", lat: 14.7077, lng: 120.9462, tagline: "Metro Manila" }, // 714,978 / 47.02 = 15,206
  { slug: "paranaque", name: "Parañaque", province: "Metro Manila", islandGroup: "Luzon", lat: 14.5007, lng: 120.9915, tagline: "Metro Manila" }, // 689,992 / 46.57 = 14,816
  { slug: "mandaue", name: "Mandaue", province: "Cebu", islandGroup: "Visayas", lat: 10.3245, lng: 123.9428, tagline: "Metro Cebu" }, // 364,116 / 25.18 = 14,461
  { slug: "bacoor", name: "Bacoor", province: "Cavite", islandGroup: "Luzon", lat: 14.4594, lng: 120.9401, tagline: "Cavite" }, // 664,625 / 46.17 = 14,395
  { slug: "muntinlupa", name: "Muntinlupa", province: "Metro Manila", islandGroup: "Luzon", lat: 14.3949, lng: 121.0444, tagline: "Metro Manila" }, // 543,445 / 39.75 = 13,672
  { slug: "san-pedro", name: "San Pedro", province: "Laguna", islandGroup: "Luzon", lat: 14.362, lng: 121.0574, tagline: "Laguna" }, // 326,001 / 24.05 = 13,555
  { slug: "binan", name: "Biñan", province: "Laguna", islandGroup: "Luzon", lat: 14.3373, lng: 121.0827, tagline: "Laguna" }, // 407,437 / 40.27 = 10,118
  { slug: "cavite-city", name: "Cavite City", province: "Cavite", islandGroup: "Luzon", lat: 14.482, lng: 120.9089, tagline: "Cavite" }, // 100,674 / 10.89 = 9,245
  { slug: "lapu-lapu", name: "Lapu-Lapu", province: "Cebu", islandGroup: "Visayas", lat: 10.3109, lng: 123.9494, tagline: "Metro Cebu" }, // 497,604 / 58.10 = 8,565
  { slug: "cabuyao", name: "Cabuyao", province: "Laguna", islandGroup: "Luzon", lat: 14.277, lng: 121.1232, tagline: "Laguna" }, // 355,330 / 43.30 = 8,206
  { slug: "dasmarinas", name: "Dasmariñas", province: "Cavite", islandGroup: "Luzon", lat: 14.327, lng: 120.937, tagline: "Cavite" }, // 703,141 / 90.13 = 7,801
  { slug: "santa-rosa", name: "Santa Rosa", province: "Laguna", islandGroup: "Luzon", lat: 14.3157, lng: 121.1122, tagline: "Laguna" }, // 414,812 / 54.84 = 7,564
];

/** Densest first; `isActive` is the default on first insert only, after that admins own it. */
export const destinations: Destination[] = cities.map(({ lat, lng, ...c }) => ({ ...c, kind: "city", center: { lat, lng }, isActive: true }));

/**
 * Place tags, the "purist" taxonomy (decisions 2026-12-26): who the place is for, how it feels, practical facts, price,
 * and per category the details a connoisseur looks for (is the coffee roasted in-house or a chain? lights at night on
 * the court? an ukay or a local brand?). Groups in display order; tags in order within their group. Slugs are stable
 * forever; labels and icons can be changed in Settings → Tags. `categories` = category slugs the group applies to
 * (absent = every category). `alsoIn` = other groups the same tag shows under. `icon` = a key of the tag icon registry
 * (src/lib/tag-icons.ts), filled only where a tag has none. Insert-only by slug.
 */
export type ReferenceTagGroup = {
  slug: string;
  label: string;
  /** Pick one (segmented control). */
  single?: boolean;
  categories?: string[];
  tags: { slug: string; label: string; icon?: string; alsoIn?: string[]; sortOrder?: number }[];
};

export const tagGroups: ReferenceTagGroup[] = [
  {
    slug: "good-for",
    label: "Good for",
    tags: [
      { slug: "date-night", label: "Date night", icon: "heart" },
      { slug: "solo", label: "Solo", icon: "user" },
      { slug: "barkada", label: "Barkada", icon: "users" },
      { slug: "family-with-kids", label: "Family with kids", icon: "baby" },
      { slug: "work-study", label: "Work / study", icon: "laptop" },
      { slug: "pet-friendly", label: "Pets welcome", icon: "paw-print" },
    ],
  },
  {
    slug: "vibe",
    label: "Vibe",
    tags: [
      { slug: "intimate", label: "Intimate", icon: "lamp" },
      { slug: "cozy", label: "Cozy", icon: "armchair" },
      { slug: "quiet", label: "Quiet", icon: "volume-x" },
      { slug: "lively", label: "Lively", icon: "party-popper" },
      { slug: "playful", label: "Playful", icon: "dices" },
      { slug: "aesthetic", label: "Aesthetic / photo spot", icon: "camera" },
      { slug: "hole-in-the-wall", label: "Hole-in-the-wall", icon: "door-open" },
      { slug: "local-favourite", label: "Local favourite", icon: "heart-handshake" },
    ],
  },
  {
    slug: "practical",
    label: "Practical",
    tags: [
      { slug: "parking", label: "Parking", icon: "square-parking" },
      { slug: "aircon", label: "Aircon", icon: "snowflake" },
      { slug: "wifi", label: "Wi-Fi", icon: "wifi" },
      { slug: "power-outlets", label: "Power outlets", icon: "plug-zap" },
      { slug: "open-late", label: "Open late", icon: "moon" },
      { slug: "cash-only", label: "Cash only", icon: "banknote" },
      { slug: "reservations", label: "Reservations", icon: "calendar-check" },
      { slug: "wheelchair-access", label: "Wheelchair access", icon: "accessibility" },
    ],
  },
  {
    // No icons: the ₱ marks are the icon.
    slug: "price",
    label: "Price",
    single: true,
    tags: [
      { slug: "price-budget", label: "₱ · Budget" },
      { slug: "price-mid", label: "₱₱ · Mid-range" },
      { slug: "price-splurge", label: "₱₱₱ · Splurge" },
    ],
  },
  {
    slug: "coffee-craft",
    label: "Coffee & craft",
    categories: ["food"],
    tags: [
      { slug: "specialty-coffee", label: "Specialty coffee", icon: "coffee" },
      { slug: "roasts-in-house", label: "Roasts in-house", icon: "flame" },
      { slug: "single-origin", label: "Single origin", icon: "map-pin" },
      { slug: "pour-over", label: "Pour-over / filter", icon: "droplet" },
      { slug: "espresso-bar", label: "Espresso bar", icon: "gauge" },
      { slug: "local-beans", label: "Local beans", icon: "sprout" },
      { slug: "matcha-tea", label: "Matcha & tea", icon: "leaf" },
      { slug: "baked-in-house", label: "Baked in-house", icon: "croissant" },
      // Last in the group. Coffee & craft and Kitchen are both Food now, so it lives here only (no alsoIn).
      { slug: "chain", label: "Chain", icon: "link", sortOrder: 99 },
    ],
  },
  {
    slug: "kitchen",
    label: "Kitchen",
    categories: ["food"],
    tags: [
      { slug: "homegrown", label: "Homegrown / family-run", icon: "house" },
      { slug: "chef-driven", label: "Chef-driven", icon: "chef-hat" },
      { slug: "filipino-heritage", label: "Filipino heritage", icon: "soup" },
      { slug: "regional-specialty", label: "Regional specialty", icon: "map" },
      { slug: "street-food", label: "Street food", icon: "drumstick" },
      { slug: "farm-to-table", label: "Farm-to-table", icon: "wheat" },
      { slug: "vegetarian-friendly", label: "Vegetarian-friendly", icon: "salad" },
      { slug: "halal", label: "Halal", icon: "moon-star" },
      { slug: "eat-all-you-can", label: "Eat-all-you-can", icon: "utensils-crossed" },
    ],
  },
  {
    slug: "drinks",
    label: "Drinks",
    categories: ["food", "events"],
    tags: [
      { slug: "craft-cocktails", label: "Craft cocktails", icon: "martini" },
      { slug: "craft-beer", label: "Craft beer", icon: "beer" },
      { slug: "natural-wine", label: "Natural wine", icon: "grape" },
      { slug: "speakeasy", label: "Speakeasy", icon: "key-round" },
      { slug: "live-music", label: "Live music", icon: "music" },
      { slug: "rooftop", label: "Rooftop", icon: "building-2" },
      { slug: "videoke", label: "Videoke", icon: "mic-vocal" },
    ],
  },
  {
    // Pickleball is left out on purpose (owner's taste); admins can add it in Settings → Tags.
    slug: "sport",
    label: "Sport",
    categories: ["sports"],
    tags: [
      { slug: "basketball", label: "Basketball", icon: "basketball" },
      { slug: "badminton", label: "Badminton", icon: "shuttlecock" },
      { slug: "volleyball", label: "Volleyball", icon: "volleyball" },
      { slug: "tennis", label: "Tennis", icon: "tennis-ball" },
      { slug: "futsal-football", label: "Futsal / football", icon: "football" },
      { slug: "boxing-muay-thai", label: "Boxing / Muay Thai", icon: "boxing-glove" },
      { slug: "climbing", label: "Climbing", icon: "mountain" },
      { slug: "weights-gym-floor", label: "Weights / gym floor", icon: "dumbbell" },
      { slug: "functional-training", label: "Functional / CrossFit-style", icon: "biceps-flexed" },
      { slug: "swimming", label: "Swimming", icon: "person-swimming" },
      { slug: "running-track", label: "Running track", icon: "person-running" },
    ],
  },
  {
    slug: "court-gym",
    label: "Court & gym",
    categories: ["sports"],
    tags: [
      { slug: "indoor", label: "Indoor", icon: "warehouse" },
      { slug: "covered-outdoor", label: "Covered outdoor", icon: "umbrella" },
      { slug: "lights-at-night", label: "Lights at night", icon: "lightbulb" },
      { slug: "hourly-court-rental", label: "Hourly court rental", icon: "hourglass" },
      { slug: "walk-ins-welcome", label: "Walk-ins welcome", icon: "footprints" },
      { slug: "day-pass", label: "Day pass", icon: "calendar-clock" },
      { slug: "members-only", label: "Members only", icon: "user-check" },
      { slug: "coaches-trainers", label: "Coaches / trainers", icon: "whistle" },
      { slug: "showers", label: "Showers", icon: "shower-head" },
      { slug: "lockers", label: "Lockers", icon: "lock" },
      { slug: "equipment-rental", label: "Equipment rental", icon: "package" },
    ],
  },
  {
    slug: "style",
    label: "Style",
    categories: ["clothing"],
    tags: [
      { slug: "streetwear", label: "Streetwear", icon: "shirt" },
      { slug: "thrift-ukay-ukay", label: "Thrift / ukay-ukay", icon: "recycle" },
      { slug: "vintage", label: "Vintage", icon: "clock" },
      { slug: "local-brand", label: "Local brand", icon: "tag" },
      { slug: "sneakers", label: "Sneakers", icon: "sport-shoe" },
      { slug: "limited-drops", label: "Limited drops", icon: "sparkles" },
      { slug: "tailor-made", label: "Tailor-made", icon: "scissors" },
      { slug: "workwear", label: "Workwear", icon: "hard-hat" },
    ],
  },
  {
    slug: "shop",
    label: "Shop",
    categories: ["clothing"],
    tags: [
      { slug: "fitting-room", label: "Fitting room", icon: "door-closed" },
      { slug: "alterations", label: "Alterations", icon: "ruler" },
      { slug: "plus-sizes", label: "Plus sizes", icon: "circle-plus" },
      { slug: "sells-online", label: "Sells online too", icon: "globe" },
    ],
  },
  {
    slug: "sound",
    label: "Sound",
    categories: ["events"],
    tags: [
      { slug: "indie-alternative", label: "Indie / alternative", icon: "guitar" },
      { slug: "rock-punk", label: "Rock / punk", icon: "zap" },
      { slug: "hip-hop-rap", label: "Hip-hop / rap", icon: "mic" },
      { slug: "jazz", label: "Jazz", icon: "piano" },
      { slug: "electronic", label: "Electronic", icon: "disc-3" },
      { slug: "acoustic-opm", label: "Acoustic / OPM", icon: "radio" },
      { slug: "open-mic", label: "Open mic", icon: "mic-vocal" },
    ],
  },
  {
    slug: "venue",
    label: "Venue",
    categories: ["events"],
    tags: [
      { slug: "intimate-room", label: "Small & sweaty", icon: "flame" },
      { slug: "standing-room", label: "Standing room", icon: "person-standing" },
      { slug: "seated", label: "Seated", icon: "sofa" },
      { slug: "cover-charge", label: "Cover charge", icon: "ticket" },
      { slug: "free-entry", label: "Free entry", icon: "ticket-check" },
      { slug: "all-ages", label: "All ages", icon: "users-round" },
      { slug: "eighteen-plus", label: "18+", icon: "id-card" },
      { slug: "full-bar", label: "Full bar", icon: "wine" },
      { slug: "gig-calendar-online", label: "Gig calendar online", icon: "calendar-days" },
    ],
  },
];

/** Categories retired on 2026-12-26 (café, bar, beach, ...): their places moved to Food (migration 0010). */
export const legacyCategories = {
  remap: Object.fromEntries(["cafe", "bar", "beach", "viewpoint", "nature", "tour", "sights", "stay", "shopping"].map((slug) => [slug, "food"])) as Record<string, string>,
};

/**
 * The first tag list (Amenities: parking, pet-friendly · Vibe: intimate, community · Size: small, commercial), replaced on
 * 2026-12-26. The seed converts a database that still has it once: parking → Practical, pet-friendly → Good for
 * ("Pets welcome"), community → local-favourite, commercial → chain (Café/Food places only), small dropped.
 */
export const legacyTags = {
  groups: ["amenities", "size"],
  remap: { community: "local-favourite", commercial: "chain" } as Record<string, string>,
  removed: ["small", "commercial", "community"],
};
