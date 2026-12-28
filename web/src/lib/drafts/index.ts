import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories, destinations } from "@/db/schema";
import { LIKELY_DUPLICATE } from "@/lib/identity";
import { expandMapsLink } from "@/lib/maps-links";
import { PlaceError, createPlace, findMatches } from "@/lib/places";
import { parseLocation } from "@/lib/submissions/location";

const text = (max: number) => z.string().trim().max(max);

/** One place as sent. Strict: anything else (a status, "author verified", photos) is refused, not ignored. */
export const draftSchema = z.strictObject({
  name: text(120).min(1),
  /** City slug: "pasig". */
  city: text(60).min(1),
  /** Neighbourhood name: "Buting". Matched to one the city has; otherwise kept as the place's area text. */
  neighbourhood: text(60).optional(),
  /** Category slug: "food". */
  category: text(60).min(1),
  /** A Google Maps link or "lat, lng". */
  location: text(2000).min(1),
  description: text(2000).default(""),
  tip: text(300).optional(),
  hours: text(200).optional(),
  address: text(300).optional(),
  /** Tag slugs: "date-night". */
  tags: z.array(text(60).min(1)).max(20).default([]),
});
export const draftsSchema = z.strictObject({ places: z.array(draftSchema).min(1).max(20) });
export type Draft = z.output<typeof draftSchema>;
export type DraftResult = { name: string } & ({ ok: true; id: string } | { ok: false; reason: string });

async function saveDraft(d: Draft): Promise<DraftResult> {
  const no = (reason: string): DraftResult => ({ name: d.name, ok: false, reason });
  const [[city], [category]] = await Promise.all([
    db.select({ id: destinations.id }).from(destinations).where(and(eq(destinations.slug, d.city), eq(destinations.isActive, true))).limit(1),
    db.select({ id: categories.id }).from(categories).where(eq(categories.slug, d.category)).limit(1),
  ]);
  if (!city) return no(`No city "${d.city}".`);
  if (!category) return no(`No category "${d.category}".`);
  const at = parseLocation(await expandMapsLink(d.location));
  if (!at) return no("Couldn't read a pin from that location.");

  const [match] = await findMatches({ name: d.name, lat: at.lat, lng: at.lng, destinationId: city.id, address: d.address }, { limit: 1 });
  if (match && match.score >= LIKELY_DUPLICATE) return no(`Looks like "${match.place.name}", which is already there (${match.place.status}).`);

  try {
    // A system actor can't approve or verify: createPlace refuses both, so this is always a draft.
    const place = await createPlace(
      {
        destinationId: city.id, categoryId: category.id, name: d.name, area: d.neighbourhood ?? "", ...at,
        description: d.description, tip: d.tip, hours: d.hours, address: d.address, tagSlugs: d.tags,
      },
      { type: "system", id: "drafts-api" },
    );
    return { name: d.name, ok: true, id: place.id };
  } catch (err) {
    if (err instanceof PlaceError) return no(err.message);
    throw err;
  }
}

/** Saves each place as a draft for staff to check and publish. One bad place doesn't stop the others; one at a time, so two copies in one batch are caught. */
export async function saveDrafts(drafts: Draft[]): Promise<DraftResult[]> {
  const results: DraftResult[] = [];
  for (const d of drafts) results.push(await saveDraft(d));
  return results;
}
