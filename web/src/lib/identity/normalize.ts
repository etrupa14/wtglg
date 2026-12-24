/**
 * Text normalisation for place identity. Pure functions: no I/O, safe to import anywhere
 * (including the seed script).
 */

/** Lowercase, strip accents (ñ -> n), turn punctuation into spaces and collapse whitespace. */
function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "") // "Lola's" -> "lolas", not "lola s"
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Words that say what a place IS rather than which place it is. "Bahay Kape", "Bahay Café" and
 * "The Bahay Coffee Shop" should compare equal. Reviewed list; add to it only when a real
 * duplicate slipped through, and never add words that distinguish places (e.g. "house", "garden").
 */
export const FILLER_WORDS: ReadonlySet<string> = new Set([
  "the",
  "and",
  "cafe",
  "restaurant",
  "resto",
  "bar",
  "beach",
  "resort",
  "coffee",
  "kape", // Filipino for coffee
  "kitchen",
  "eatery",
  "bistro",
  "grill",
  "shop",
  "inc",
  "co",
]);

/**
 * The comparison key for a place name. If every word is filler ("The Coffee Bar") the folded name
 * is kept as-is so the key is never empty.
 */
export function normalizeName(name: string): string {
  const words = fold(name).split(" ").filter(Boolean);
  const kept = words.filter((w) => !FILLER_WORDS.has(w));
  return (kept.length ? kept : words).join(" ");
}

const ADDRESS_ABBREVIATIONS: Record<string, string> = {
  st: "street",
  rd: "road",
  ave: "avenue",
  blvd: "boulevard",
  brgy: "barangay",
  bgy: "barangay",
  hwy: "highway",
  bldg: "building",
  flr: "floor",
};

/** Words that appear in nearly every Philippine address and say nothing about which one. */
const ADDRESS_NOISE = new Set(["philippines", "ph"]);

/** A comparison key for an address: folded, abbreviations expanded, country and postcode dropped. */
export function normalizeAddress(address: string): string {
  return fold(address)
    .split(" ")
    .filter((w) => w && !ADDRESS_NOISE.has(w) && !/^\d{4}$/.test(w)) // PH postcodes are 4 digits
    .map((w) => ADDRESS_ABBREVIATIONS[w] ?? w)
    .join(" ");
}

const MAX_SLUG_LENGTH = 80;

/**
 * URL slug from a name. When `destinationSlug` is given, a redundant trailing destination
 * ("bahay-kape-siargao" in /siargao/...) is dropped, since the destination is already in the URL.
 */
export function slugify(name: string, destinationSlug?: string): string {
  let slug = fold(name).replace(/ /g, "-");
  if (destinationSlug && slug.length > destinationSlug.length + 1 && slug.endsWith(`-${destinationSlug}`)) {
    slug = slug.slice(0, -(destinationSlug.length + 1));
  }
  slug = slug.slice(0, MAX_SLUG_LENGTH).replace(/-+$/, "");
  return slug || "place";
}

/** `base`, then `base-2`, `base-3`, ... until `isTaken` says the slug is free. */
export async function uniqueSlug(base: string, isTaken: (slug: string) => boolean | Promise<boolean>): Promise<string> {
  if (!(await isTaken(base))) return base;
  for (let n = 2; n <= 1000; n++) {
    const candidate = `${base}-${n}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error(`Could not find a free slug for "${base}"`);
}
