import type { Category, CategorySlug } from "./types";

/** Launch categories. Safe to import from client components. */
export const categories: Category[] = [
  { slug: "food", name: "Food", plural: "Food" },
  { slug: "cafe", name: "Café", plural: "Cafés" },
  { slug: "bar", name: "Bar", plural: "Bars" },
  { slug: "beach", name: "Beach", plural: "Beaches" },
  { slug: "viewpoint", name: "Viewpoint", plural: "Viewpoints" },
  { slug: "nature", name: "Nature", plural: "Nature" },
  { slug: "tour", name: "Island tour", plural: "Island tours" },
  { slug: "sights", name: "Sight", plural: "Sights" },
  { slug: "stay", name: "Stay", plural: "Stays" },
  { slug: "shopping", name: "Shopping", plural: "Shopping" },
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
