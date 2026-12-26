/**
 * "Also near Buting": places of the same kind just outside a neighbourhood, across city borders, nearest first.
 * Pure, so the page and tests share it.
 */
import { travelEstimate } from "../maps";
import { matchesTopic, type Topic } from "../topics";
import type { Place } from "../types";
import { placeArea, topicSubject } from "../where";

/** `area` is "Kapitolyo", or "Pinagsama, Taguig" in another city; distances are from the middle of the neighbourhood's places. */
export type NearbyEntry = { id: string; name: string; href: string; area: string; distance: string; time: string };

/** A short list: this page is about the neighbourhood itself. */
export const MAX_NEARBY = 4;

export function pickNearby(
  hits: { place: Place; km: number }[],
  topic: Pick<Topic, "rule">,
  here: { city: string; neighbourhood: string },
  cities: { slug: string; name: string }[],
): NearbyEntry[] {
  return hits
    .filter(({ place: p }) => !(p.destinationSlug === here.city && p.neighbourhood?.slug === here.neighbourhood) && matchesTopic(topic, topicSubject(p)))
    .slice(0, MAX_NEARBY)
    .map(({ place: p, km }) => {
      const { distance, time } = travelEstimate(km);
      const city = cities.find((c) => c.slug === p.destinationSlug)?.name ?? "";
      const area = placeArea(p);
      return { id: p.id, name: p.name, href: `/${p.destinationSlug}/${p.slug}`, area: p.destinationSlug === here.city ? area || city : [area, city].filter(Boolean).join(", "), distance, time };
    });
}
