/**
 * SAMPLE data for tests and CI only: places and their Wikimedia Commons photos.
 * Run with `npm run db:seed:sample`, after `npm run db:seed` (reference destinations and categories must exist).
 * Also inserts the SAMPLE destinations the sample places need that are not reference cities (siargao, el-nido,
 * cebu-city, baguio, taguig-bgc; see `sampleDestinations`), only if missing.
 * Refuses to run when NODE_ENV=production unless `--allow-production` is passed.
 * Upserts by slug. Moderation state is left alone on re-runs (status, publishedAt).
 * Remove it again with `npm run db:remove-sample`.
 *
 * Sample places have no known phone, website or social accounts (the café, restaurant and bar names
 * are invented), so no identifiers are seeded.
 */
import { and, eq } from "drizzle-orm";
import { categories, destinations, photos, places } from "../src/db/schema";
import { sampleDestinations, places as samplePlaces } from "../src/lib/data/sample";
import { normalizeAddress, normalizeName } from "../src/lib/identity";
import { client, db } from "./connect";

if (process.env.NODE_ENV === "production" && !process.argv.includes("--allow-production")) {
  console.error("Refusing to load sample data with NODE_ENV=production. Pass --allow-production if you really mean it.");
  process.exit(1);
}

/** Photo widths are stored so the layout knows the shape before the image loads. */
const PHOTO_WIDTH = 1000;

async function seed() {
  const now = Date.now();

  const insertedDestinations = await db
    .insert(destinations)
    .values(
      sampleDestinations.map((d, i) => ({
        slug: d.slug,
        name: d.name,
        kind: d.kind,
        province: d.province,
        islandGroup: d.islandGroup,
        center: { x: d.center.lng, y: d.center.lat },
        tagline: d.tagline,
        isActive: d.isActive,
        sortOrder: 1000 + i, // after the reference cities
      })),
    )
    .onConflictDoNothing({ target: destinations.slug })
    .returning({ id: destinations.id });

  const destinationIds = new Map((await db.select({ id: destinations.id, slug: destinations.slug }).from(destinations)).map((d) => [d.slug, d.id]));
  const categoryIds = new Map((await db.select({ id: categories.id, slug: categories.slug }).from(categories)).map((c) => [c.slug, c.id]));

  let photoRows = 0;
  for (const [i, p] of samplePlaces.entries()) {
    const destinationId = destinationIds.get(p.destinationSlug);
    const categoryId = categoryIds.get(p.category);
    if (!destinationId || !categoryId) throw new Error(`Unknown destination or category for ${p.slug}. Run \`npm run db:seed\` first.`);
    const approved = p.status === "approved";

    const content = {
      categoryId,
      name: p.name,
      nameNormalized: normalizeName(p.name),
      description: p.description,
      area: p.area,
      address: p.address,
      addressNormalized: normalizeAddress(p.address),
      location: { x: p.location.lng, y: p.location.lat },
      hours: p.hours ?? null,
      tip: p.tip ?? null,
      isHiddenGem: p.tags.includes("gem"),
      isCommunityPick: p.tags.includes("community"),
    };
    const [row] = await db
      .insert(places)
      .values({
        ...content,
        slug: p.slug,
        destinationId,
        status: p.status,
        // Increasing timestamps keep the sample order stable (lists sort by publishedAt).
        publishedAt: approved ? new Date(now - (samplePlaces.length - i) * 1000) : null,
      })
      .onConflictDoUpdate({ target: [places.destinationId, places.slug], set: content })
      .returning({ id: places.id });

    // Only real (Wikimedia Commons) photos are seeded; the in-memory placeholders have no src.
    const real = p.photos.filter((ph) => ph.src);
    if (!real.length) continue;
    const existing = new Map(
      (await db.select({ id: photos.id, key: photos.storageKey }).from(photos).where(eq(photos.placeId, row.id))).map((r) => [r.key, r.id]),
    );
    for (const [n, ph] of real.entries()) {
      const values = {
        width: PHOTO_WIDTH,
        height: Math.round(PHOTO_WIDTH * ph.ratio),
        caption: ph.caption,
        credit: ph.credit,
        sourceUrl: ph.sourceUrl ?? null,
        status: "approved" as const,
        isCover: n === 0,
        sortOrder: n,
      };
      const id = existing.get(ph.src!);
      if (id) await db.update(photos).set(values).where(and(eq(photos.id, id), eq(photos.placeId, row.id)));
      else await db.insert(photos).values({ ...values, placeId: row.id, storageKey: ph.src!, rightsConfirmedAt: new Date() });
      photoRows++;
    }
  }

  console.log(`Sample data: ${insertedDestinations.length} sample destinations inserted, ${samplePlaces.length} places, ${photoRows} photos.`);
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => client.end());
