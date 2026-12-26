import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { neighbourhoods, places, slugRedirects } from "@/db/schema";
import type { Executor } from "./places/db";
import { TOPIC_SLUGS } from "./topics";

/**
 * One URL space per city: `/<city>/<x>` is a place, a topic landing page or a neighbourhood page. The page resolves `x`
 * in that order (topic, place, neighbourhood), and this check keeps the three apart when a slug is made, so a URL
 * always means one thing:
 * - topic slugs (src/lib/topics.ts) are reserved in every city;
 * - a place slug, an old place slug that still redirects, and a neighbourhood slug are unique together within a city.
 */
export function isReservedSlug(slug: string): boolean {
  return TOPIC_SLUGS.has(slug);
}

/** Is `slug` already used in this city by a topic, another place (or its redirect) or another neighbourhood? */
export async function citySlugTaken(
  executor: Executor,
  destinationId: string,
  slug: string,
  except: { placeId?: string; neighbourhoodId?: string } = {},
): Promise<boolean> {
  if (isReservedSlug(slug)) return true;
  const [place] = await executor
    .select({ id: places.id })
    .from(places)
    .where(and(eq(places.destinationId, destinationId), eq(places.slug, slug), except.placeId ? ne(places.id, except.placeId) : undefined))
    .limit(1);
  if (place) return true;
  const [redirect] = await executor
    .select({ id: slugRedirects.placeId })
    .from(slugRedirects)
    .where(and(eq(slugRedirects.destinationId, destinationId), eq(slugRedirects.oldSlug, slug), except.placeId ? ne(slugRedirects.placeId, except.placeId) : undefined))
    .limit(1);
  if (redirect) return true;
  const [hood] = await executor
    .select({ id: neighbourhoods.id })
    .from(neighbourhoods)
    .where(and(eq(neighbourhoods.destinationId, destinationId), eq(neighbourhoods.slug, slug), except.neighbourhoodId ? ne(neighbourhoods.id, except.neighbourhoodId) : undefined))
    .limit(1);
  return Boolean(hood);
}
