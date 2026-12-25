/**
 * Reference-data seed: the Philippine destinations and the place categories.
 * Run with `npm run db:seed`. Production-safe and idempotent: inserts rows that are missing (by slug)
 * and never updates existing ones, so edits made in the admin (names, taglines, active flag, order) are kept.
 * Sample places and photos are a separate, non-production step: `npm run db:seed:sample`.
 */
import { categories, destinations } from "../src/db/schema";
import { categories as referenceCategories, destinations as referenceDestinations } from "./reference-data";
import { client, db } from "./connect";

async function seed() {
  const insertedDestinations = await db
    .insert(destinations)
    .values(
      referenceDestinations.map((d, i) => ({
        slug: d.slug,
        name: d.name,
        kind: d.kind,
        province: d.province,
        islandGroup: d.islandGroup,
        center: { x: d.center.lng, y: d.center.lat },
        tagline: d.tagline,
        isActive: d.isActive,
        sortOrder: i,
      })),
    )
    .onConflictDoNothing({ target: destinations.slug })
    .returning({ id: destinations.id });

  const insertedCategories = await db
    .insert(categories)
    .values(referenceCategories.map((c, i) => ({ slug: c.slug, name: c.name, plural: c.plural, sortOrder: i })))
    .onConflictDoNothing({ target: categories.slug })
    .returning({ id: categories.id });

  console.log(
    `Reference data: ${insertedDestinations.length} of ${referenceDestinations.length} destinations and ` +
      `${insertedCategories.length} of ${referenceCategories.length} categories inserted (existing rows left untouched).`,
  );
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => client.end());
