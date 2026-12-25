import type { PlanItem } from "@/lib/plans/store";
import type { Place } from "@/lib/types";

/** The snapshot of a place that a plan keeps. */
export function toPlanItem(place: Place): PlanItem {
  return {
    placeId: place.id,
    slug: place.slug,
    destinationSlug: place.destinationSlug,
    name: place.name,
    category: place.category,
    tone: place.photos[0]?.tone ?? "neutral",
    lat: place.location.lat,
    lng: place.location.lng,
  };
}
