import type { Category, CategorySlug } from "./types";

/**
 * Launch categories (decision 2026-12-26), in display order. `icon` is the lucide icon name stored in
 * `categories.icon`; CategoryIcon bundles the matching components. Safe to import from client components and from
 * the migrate image (no dependencies).
 */
export const categories: (Category & { icon: string })[] = [
  { slug: "food", name: "Food", plural: "Food", icon: "utensils" }, // restaurants, cafés, bakeries, street food
  { slug: "sports", name: "Sports", plural: "Courts & gyms", icon: "dumbbell" }, // courts, gyms, boxing, climbing
  { slug: "clothing", name: "Clothing", plural: "Clothing shops", icon: "shirt" }, // streetwear, ukay, local brands, sneakers
  { slug: "events", name: "Gigs & events", plural: "Gig spots", icon: "mic-vocal" }, // gig bars, venues, concert halls
];

export function categoryName(slug: CategorySlug): string {
  const known = categories.find((c) => c.slug === slug)?.name;
  if (known) return known;
  // A category added in admin: show a readable label, never the raw slug.
  const words = String(slug).replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Place";
}

/** The label for a place's category: the database name when the data layer supplied it. */
export function placeCategoryName(place: { category: CategorySlug; categoryName?: string }): string {
  return place.categoryName || categoryName(place.category);
}
