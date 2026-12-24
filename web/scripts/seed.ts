/**
 * Idempotent seed of the sample data: destinations, categories, places and their photos.
 * Run with `npm run db:seed`. Upserts by slug, so re-running updates content and never duplicates.
 * Moderation state is left alone on re-runs (status, publishedAt), so a place a moderator hid stays hidden.
 *
 * Sample places have no known phone, website or social accounts (the café, restaurant and bar names
 * are invented), so no identifiers are seeded.
 */
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { categories, destinations, photos, places } from "../src/db/schema";
import { categories as sampleCategories } from "../src/lib/categories";
import { destinations as sampleDestinations, places as samplePlaces } from "../src/lib/data/sample";
import { normalizeAddress, normalizeName } from "../src/lib/identity";

try {
  process.loadEnvFile(".env");
} catch {
  // DATABASE_URL may come from the environment (CI)
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");

const client = postgres(url, { max: 1 });
const db = drizzle(client);

/** Photo widths are stored so the layout knows the shape before the image loads. */
const PHOTO_WIDTH = 1000;

async function seed() {
  const now = Date.now();

  await db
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
        sortOrder: i,
      })),
    )
    .onConflictDoUpdate({
      target: destinations.slug,
      set: {
        name: sqlExcluded("name"),
        kind: sqlExcluded("kind"),
        province: sqlExcluded("province"),
        islandGroup: sqlExcluded("island_group"),
        center: sqlExcluded("center"),
        tagline: sqlExcluded("tagline"),
        isActive: sqlExcluded("is_active"),
        sortOrder: sqlExcluded("sort_order"),
      },
    });

  await db
    .insert(categories)
    .values(sampleCategories.map((c, i) => ({ slug: c.slug, name: c.name, plural: c.plural, sortOrder: i })))
    .onConflictDoUpdate({
      target: categories.slug,
      set: { name: sqlExcluded("name"), plural: sqlExcluded("plural"), sortOrder: sqlExcluded("sort_order") },
    });

  const destinationIds = new Map((await db.select({ id: destinations.id, slug: destinations.slug }).from(destinations)).map((d) => [d.slug, d.id]));
  const categoryIds = new Map((await db.select({ id: categories.id, slug: categories.slug }).from(categories)).map((c) => [c.slug, c.id]));

  let photoRows = 0;
  for (const [i, p] of samplePlaces.entries()) {
    const destinationId = destinationIds.get(p.destinationSlug);
    const categoryId = categoryIds.get(p.category);
    if (!destinationId || !categoryId) throw new Error(`Unknown destination or category for ${p.slug}`);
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

  const count = async (table: typeof destinations | typeof categories | typeof places | typeof photos) => (await db.select().from(table)).length;
  console.log(
    `Seeded: ${sampleDestinations.length} destinations, ${sampleCategories.length} categories, ${samplePlaces.length} places, ${photoRows} photos ` +
      `(table totals: destinations ${await count(destinations)}, categories ${await count(categories)}, places ${await count(places)}, photos ${await count(photos)})`,
  );
}

/** `excluded.<column>`: the value that would have been inserted. */
function sqlExcluded(column: string) {
  return sql.raw(`excluded."${column}"`);
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => client.end());
