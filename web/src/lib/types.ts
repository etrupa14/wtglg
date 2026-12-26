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

/** The launch categories (decision 2026-12-26: food, courts & gyms, clothing shops, gig spots). */
export type CategorySlug = "food" | "sports" | "clothing" | "events";

export type Category = { slug: CategorySlug; name: string; plural: string };

/** Staff highlights shown as badges, in badge priority order: author verified, hidden gem, community pick. */
export type PlaceTag = "verified" | "gem" | "community";

/**
 * A tag staff picked from the shared list (Vibe: Intimate, Price: ₱₱ Mid-range, Coffee & craft: ..., see the `tags` table)
 * as it appears on a place. `group` is the heading's label, as shown for the place's category; `single` = a pick-one group
 * (Price), shown next to the category; `scoped` = a category's own group (Coffee & craft).
 */
export type PlaceLabel = {
  slug: string;
  label: string;
  /** Tag icon registry key (src/lib/tag-icons.ts); null or "" = no icon. */
  icon: string | null;
  group: string;
  groupSlug: string;
  single: boolean;
  scoped: boolean;
};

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
  /** We hold rights to use it beyond the place page (landing pages, structured data, share images). See lib/seo/photo-rights. */
  permitted?: boolean;
};

/** A neighbourhood as shown with a place ("Buting"). */
export type NeighbourhoodLabel = { name: string; slug: string };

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
  /** When the business approved this page through its preview link (ISO); absent = not owner verified. */
  ownerVerifiedAt?: string;
  status: PlaceStatus;
  location: { lat: number; lng: number };
  /** What locals call the part of the city it's in; absent = not set. Shown before the city ("Buting, Pasig"). */
  neighbourhood?: NeighbourhoodLabel;
  /** Legacy free-text area, used only when there is no neighbourhood. */
  area: string;
  address: string;
  description: string;
  hours?: string;
  tip?: string;
  photos: Photo[];
  /** Last change (ISO), for sitemap lastmod. Absent on sample data. */
  updatedAt?: string;
  phone?: string;
  website?: string;
};
