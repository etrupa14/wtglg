import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { destinations, places } from "@/db/schema";

/**
 * Staff URLs for a place use its public slugs: /admin/places/pasig/yohannes-cafe (and /photos). Old id URLs
 * (/admin/places/<uuid>) still work: they redirect here.
 */
export const isUuid = (v: string) => z.uuid().safeParse(v).success;

export async function adminPlacePath(placeId: string, sub: "" | "/photos" = ""): Promise<string> {
  const [row] = await db
    .select({ city: destinations.slug, slug: places.slug })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .where(eq(places.id, placeId))
    .limit(1);
  return row ? `/admin/places/${row.city}/${row.slug}${sub}` : "/admin/places";
}

/** The place id behind /admin/places/<city>/<slug>, or null. */
export async function placeIdFromAdminPath(citySlug: string, slug: string): Promise<string | null> {
  const [row] = await db
    .select({ id: places.id })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .where(and(eq(destinations.slug, citySlug), eq(places.slug, slug)))
    .limit(1);
  return row?.id ?? null;
}
