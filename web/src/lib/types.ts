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

export type PlaceTag = "gem" | "community";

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
  status: PlaceStatus;
  location: { lat: number; lng: number };
  area: string;
  address: string;
  description: string;
  hours?: string;
  tip?: string;
  photos: Photo[];
};
