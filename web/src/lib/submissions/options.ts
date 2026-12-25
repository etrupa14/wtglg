import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { categories, destinations, places } from "@/db/schema";

/** What the "Suggest a place" form offers: every active destination (even ones with no places yet) and every category. */
export async function listSuggestOptions() {
  const [dests, cats] = await Promise.all([
    db.select({ id: destinations.id, name: destinations.name, province: destinations.province }).from(destinations).where(eq(destinations.isActive, true)).orderBy(asc(destinations.sortOrder), asc(destinations.name)),
    db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.sortOrder), asc(categories.name)),
  ]);
  return { destinations: dests, categories: cats };
}

export type PublicPlaceRef = { id: string; name: string; slug: string; destinationSlug: string; address: string; phone: string | null; website: string | null; hours: string | null; description: string };

/** An approved place by its public path "<destination>/<slug>" (what the place page links with), or null. */
export async function findPublicPlace(ref: string): Promise<PublicPlaceRef | null> {
  const [destinationSlug, slug, ...rest] = ref.split("/");
  if (!destinationSlug || !slug || rest.length) return null;
  const [row] = await db
    .select({ id: places.id, name: places.name, slug: places.slug, destinationSlug: destinations.slug, address: places.address, phone: places.phone, website: places.website, hours: places.hours, description: places.description })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .where(and(eq(destinations.slug, destinationSlug), eq(places.slug, slug), eq(places.status, "approved")))
    .limit(1);
  return row ?? null;
}
