import { placeCategoryName } from "./categories";
import { kindTopic } from "./topics";
import type { Place } from "./types";

/** The part of the city a place is in, as locals say it: its neighbourhood, else the legacy area text, else "". */
export function placeArea(place: Pick<Place, "neighbourhood" | "area">): string {
  return place.neighbourhood?.name ?? place.area ?? "";
}

/** "Buting, Pasig" (or just "Pasig"). */
export function placeWhere(place: Pick<Place, "neighbourhood" | "area">, cityName: string): string {
  return [placeArea(place), cityName].filter(Boolean).join(", ");
}

/** The tag slugs a topic rule looks at. */
export function placeTagSlugs(place: Pick<Place, "labels">): string[] {
  return place.labels.map((l) => l.slug);
}

/** What topic rules need from a place. */
export function topicSubject(place: Pick<Place, "category" | "labels" | "description">) {
  return { category: place.category, tagSlugs: placeTagSlugs(place), text: place.description };
}

/** What we call the place: "Coffee shop" when its tags say so, else its category ("Food"). */
export function placeKind(place: Pick<Place, "category" | "categoryName" | "labels" | "description">): string {
  return kindTopic(topicSubject(place))?.kind ?? placeCategoryName(place);
}
