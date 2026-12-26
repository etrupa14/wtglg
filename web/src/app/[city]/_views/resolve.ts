import "server-only";
import { getDestination, getNeighbourhood, getPlace, type DestinationSummary } from "@/lib/data";
import { getLanding, type Landing } from "@/lib/seo/landing";
import { getTopic } from "@/lib/topics";
import type { Place } from "@/lib/types";

/**
 * What `/<city>/<x>` is. One URL space per city (src/lib/slugs.ts keeps the slugs apart), resolved in this order:
 * a topic ("coffee"), a place ("yohannes-cafe"), a neighbourhood ("buting").
 */
export type CityPath =
  | { kind: "landing"; landing: Landing }
  | { kind: "place"; place: Place; destination: DestinationSummary }
  | null;

export async function resolveCityPath(city: string, slug: string): Promise<CityPath> {
  if (getTopic(slug)) {
    const landing = await getLanding(city, slug, null);
    return landing ? { kind: "landing", landing } : null;
  }
  const [destination, place] = await Promise.all([getDestination(city), getPlace(city, slug)]);
  if (destination && place) return { kind: "place", place, destination };
  if (destination && (await getNeighbourhood(city, slug))) {
    const landing = await getLanding(city, null, slug);
    return landing ? { kind: "landing", landing } : null;
  }
  return null;
}
