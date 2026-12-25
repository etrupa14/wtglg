/**
 * Reference data every environment needs: the Philippine destinations, the place categories and the place tags.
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
 * Place tags, the "purist" taxonomy (decision 2026-12-26): who the place is for, how it feels, practical facts, price,
 * and per category the details a connoisseur looks for (is the coffee roasted in-house or a chain?).
 * Groups in display order; tags in order within their group. Slugs are stable forever; labels can be renamed in
 * Settings → Tags. `categories` = category slugs the group applies to (absent = every category).
 * `alsoIn` = other groups the same tag shows under (one "Chain" tag for Café and Food). Insert-only by slug.
 */
export type ReferenceTagGroup = {
  slug: string;
  label: string;
  /** Pick one (segmented control). */
  single?: boolean;
  categories?: string[];
  tags: { slug: string; label: string; alsoIn?: string[]; sortOrder?: number }[];
};

export const tagGroups: ReferenceTagGroup[] = [
  {
    slug: "good-for",
    label: "Good for",
    tags: [
      { slug: "date-night", label: "Date night" },
      { slug: "solo", label: "Solo" },
      { slug: "barkada", label: "Barkada" },
      { slug: "family-with-kids", label: "Family with kids" },
      { slug: "work-study", label: "Work / study" },
      { slug: "pet-friendly", label: "Pets welcome" },
    ],
  },
  {
    slug: "vibe",
    label: "Vibe",
    tags: [
      { slug: "intimate", label: "Intimate" },
      { slug: "cozy", label: "Cozy" },
      { slug: "quiet", label: "Quiet" },
      { slug: "lively", label: "Lively" },
      { slug: "playful", label: "Playful" },
      { slug: "aesthetic", label: "Aesthetic / photo spot" },
      { slug: "hole-in-the-wall", label: "Hole-in-the-wall" },
      { slug: "local-favourite", label: "Local favourite" },
    ],
  },
  {
    slug: "practical",
    label: "Practical",
    tags: [
      { slug: "parking", label: "Parking" },
      { slug: "aircon", label: "Aircon" },
      { slug: "wifi", label: "Wi-Fi" },
      { slug: "power-outlets", label: "Power outlets" },
      { slug: "open-late", label: "Open late" },
      { slug: "cash-only", label: "Cash only" },
      { slug: "reservations", label: "Reservations" },
      { slug: "wheelchair-access", label: "Wheelchair access" },
    ],
  },
  {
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
    categories: ["cafe"],
    tags: [
      { slug: "specialty-coffee", label: "Specialty coffee" },
      { slug: "roasts-in-house", label: "Roasts in-house" },
      { slug: "single-origin", label: "Single origin" },
      { slug: "pour-over", label: "Pour-over / filter" },
      { slug: "espresso-bar", label: "Espresso bar" },
      { slug: "local-beans", label: "Local beans" },
      { slug: "matcha-tea", label: "Matcha & tea" },
      { slug: "baked-in-house", label: "Baked in-house" },
      // Last wherever it shows (here and in Kitchen).
      { slug: "chain", label: "Chain", alsoIn: ["kitchen"], sortOrder: 99 },
    ],
  },
  {
    slug: "kitchen",
    label: "Kitchen",
    categories: ["food"],
    tags: [
      { slug: "homegrown", label: "Homegrown / family-run" },
      { slug: "chef-driven", label: "Chef-driven" },
      { slug: "filipino-heritage", label: "Filipino heritage" },
      { slug: "regional-specialty", label: "Regional specialty" },
      { slug: "street-food", label: "Street food" },
      { slug: "farm-to-table", label: "Farm-to-table" },
      { slug: "vegetarian-friendly", label: "Vegetarian-friendly" },
      { slug: "halal", label: "Halal" },
      { slug: "eat-all-you-can", label: "Eat-all-you-can" },
    ],
  },
  {
    slug: "drinks",
    label: "Drinks",
    categories: ["bar"],
    tags: [
      { slug: "craft-cocktails", label: "Craft cocktails" },
      { slug: "craft-beer", label: "Craft beer" },
      { slug: "natural-wine", label: "Natural wine" },
      { slug: "speakeasy", label: "Speakeasy" },
      { slug: "live-music", label: "Live music" },
      { slug: "rooftop", label: "Rooftop" },
      { slug: "videoke", label: "Videoke" },
    ],
  },
  {
    slug: "outdoors",
    label: "Outdoors",
    categories: ["beach", "nature", "tour", "viewpoint"],
    tags: [
      { slug: "uncrowded", label: "Uncrowded" },
      { slug: "snorkelling", label: "Snorkelling" },
      { slug: "surf", label: "Surf" },
      { slug: "sunset-view", label: "Sunset view" },
      { slug: "camping", label: "Camping" },
      { slug: "hike-required", label: "Hike required" },
      { slug: "entrance-fee", label: "Entrance fee" },
      { slug: "boat-access-only", label: "Boat access only" },
    ],
  },
  {
    slug: "stay-type",
    label: "Stay type",
    categories: ["stay"],
    tags: [
      { slug: "boutique", label: "Boutique" },
      { slug: "homestay", label: "Homestay" },
      { slug: "hostel", label: "Hostel" },
      { slug: "glamping", label: "Glamping" },
      { slug: "beachfront", label: "Beachfront" },
      { slug: "eco-stay", label: "Eco-stay" },
    ],
  },
];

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
