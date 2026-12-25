export type IslandGroup = "Luzon" | "Visayas" | "Mindanao";

export type Destination = {
  slug: string;
  name: string;
  kind: "city" | "municipality" | "island" | "area";
  province: string;
  islandGroup: IslandGroup;
  center: { lat: number; lng: number };
  tagline: string;
  /** Shown in the picker only when active and it has approved places. */
  isActive: boolean;
};

export type CategorySlug =
  | "food"
  | "cafe"
  | "bar"
  | "beach"
  | "viewpoint"
  | "nature"
  | "tour"
  | "sights"
  | "stay"
  | "shopping";

export type Category = { slug: CategorySlug; name: string; plural: string };

/** Staff highlights shown as badges, in badge priority order: author verified, hidden gem, community pick. */
export type PlaceTag = "verified" | "gem" | "community";

/**
 * A tag staff picked from the shared list (Vibe: Intimate, Price: ₱₱ Mid-range, Coffee & craft: ..., see the `tags` table)
 * as it appears on a place. `group` is the heading's label, as shown for the place's category; `single` = a pick-one group
 * (Price), shown next to the category; `scoped` = a category's own group (Coffee & craft).
 */
export type PlaceLabel = { slug: string; label: string; group: string; groupSlug: string; single: boolean; scoped: boolean };

export type PlaceStatus = "pending" | "approved" | "rejected" | "hidden" | "merged";

/** Placeholder tint used until real photos exist. */
export type PhotoTone = "blue" | "violet" | "neutral";

export type Photo = {
  id: string;
  /** Real image URL once uploaded; sample data has none. */
  src?: string;
  tone: PhotoTone;
  /** Height ÷ width, used to lay out the masonry before the image loads. */
  ratio: number;
  caption: string;
  credit: string;
  /** Where the photo came from, for attribution (e.g. its Wikimedia Commons page). */
  sourceUrl?: string;
  status: "pending" | "approved" | "rejected";
};

export type Place = {
  id: string;
  slug: string;
  destinationSlug: string;
  name: string;
  category: CategorySlug;
  /** Display name of the category from the database (absent on sample data; see placeCategoryName). */
  categoryName?: string;
  tags: PlaceTag[];
  /** Tags from the shared list, in display order. Empty when none are set. */
  labels: PlaceLabel[];
  /** When a staff member visited and checked the details (ISO); absent = not author verified. */
  verifiedAt?: string;
  status: PlaceStatus;
  location: { lat: number; lng: number };
  area: string;
  address: string;
  description: string;
  hours?: string;
  tip?: string;
  photos: Photo[];
};
