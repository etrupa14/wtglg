/**
 * Reference-data seed: the destinations (the 25 densest Luzon and Visayas cities), the place categories and the place tags.
 * Run with `npm run db:seed`. Production-safe and idempotent: inserts rows that are missing (by slug)
 * and never updates or deletes existing ones, so edits made in the admin (names, taglines, active flag, order) are kept
 * and destinations dropped from the list (e.g. siargao, el-nido) stay in a database that already has them.
 * Exceptions: a database still on the first tag list is converted to the tag groups once (convertLegacyTags), and tags
 * with no icon get their default icon (an icon an admin set is never overwritten).
 * Sample places and photos are a separate, non-production step: `npm run db:seed:sample`.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { categories, destinations, placeTags, tagGroups, tags } from "../src/db/schema";
import { categories as referenceCategories, destinations as referenceDestinations, legacyTags, tagGroups as referenceGroups } from "./reference-data";
import { client, db } from "./connect";

/** Inserts missing tag groups and tags by slug; existing rows (admin edits) are left alone. */
async function seedTags() {
  const categoryRows = await db.select({ id: categories.id, slug: categories.slug }).from(categories);
  const categoryId = new Map(categoryRows.map((c) => [c.slug, c.id]));
  const insertedGroups = await db
    .insert(tagGroups)
    .values(
      referenceGroups.map((g, i) => ({
        slug: g.slug,
        label: g.label,
        sortOrder: i,
        single: g.single ?? false,
        categoryIds: (g.categories ?? []).map((slug) => categoryId.get(slug)).filter((id): id is string => Boolean(id)),
      })),
    )
    .onConflictDoNothing({ target: tagGroups.slug })
    .returning({ id: tagGroups.id });

  const groupRows = await db.select({ id: tagGroups.id, slug: tagGroups.slug }).from(tagGroups);
  const groupId = new Map(groupRows.map((g) => [g.slug, g.id]));
  const referenceTags = referenceGroups.flatMap((g) =>
    g.tags.map((t, i) => ({
      slug: t.slug,
      label: t.label,
      groupId: groupId.get(g.slug)!,
      alsoInGroupIds: (t.alsoIn ?? []).map((slug) => groupId.get(slug)).filter((id): id is string => Boolean(id)),
      sortOrder: t.sortOrder ?? i,
    })),
  );
  const insertedTags = await db.insert(tags).values(referenceTags).onConflictDoNothing({ target: tags.slug }).returning({ id: tags.id });

  // Default icons, only where the icon was never set (null). An admin's pick is never overwritten, and neither is "No icon"
  // (stored as an empty string for exactly this reason).
  let icons = 0;
  for (const g of referenceGroups) {
    for (const t of g.tags) {
      if (!t.icon) continue;
      const filled = await db.update(tags).set({ icon: t.icon }).where(and(eq(tags.slug, t.slug), isNull(tags.icon))).returning({ id: tags.id });
      icons += filled.length;
    }
  }

  const converted = await convertLegacyTags(referenceTags);
  return { groups: insertedGroups.length, tags: insertedTags.length, totalTags: referenceTags.length, icons, converted };
}

/**
 * One-off, idempotent: a database that still has the first tag list (its "amenities"/"size" groups exist) is moved
 * onto the new taxonomy. Runs only while a legacy group exists, so admin edits made afterwards are never undone.
 */
async function convertLegacyTags(reference: { slug: string; label: string; groupId: string; sortOrder: number }[]) {
  const legacy = await db.select({ id: tagGroups.id }).from(tagGroups).where(inArray(tagGroups.slug, legacyTags.groups));
  if (!legacy.length) return false;
  await db.transaction(async (tx) => {
    // Kept tags (parking, pet-friendly, intimate, ...) take their new group, label and order.
    for (const t of reference) {
      await tx.update(tags).set({ groupId: t.groupId, label: t.label, sortOrder: t.sortOrder }).where(eq(tags.slug, t.slug));
    }
    // The legacy "vibe" group was created by the migration from the old free-text group: give it its place.
    const vibe = referenceGroups.findIndex((g) => g.slug === "vibe");
    if (vibe >= 0) await tx.update(tagGroups).set({ sortOrder: vibe, label: referenceGroups[vibe].label }).where(eq(tagGroups.slug, "vibe"));

    // Places keep the meaning where there is one: community → local-favourite, commercial → chain (where Chain applies).
    for (const [from, to] of Object.entries(legacyTags.remap)) {
      const scope = categoryScopeOf(to);
      if (scope === null) continue;
      const categoryFilter = scope.length ? sql`and p.category_id in (select id from categories where slug in ${scope})` : sql``;
      await tx.execute(sql`
        insert into place_tags (place_id, tag_id)
        select pt.place_id, (select id from tags where slug = ${to})
        from place_tags pt join tags t on t.id = pt.tag_id join places p on p.id = pt.place_id
        where t.slug = ${from} ${categoryFilter}
        on conflict do nothing`);
    }
    await tx.delete(placeTags).where(inArray(placeTags.tagId, tx.select({ id: tags.id }).from(tags).where(inArray(tags.slug, legacyTags.removed))));
    await tx.delete(tags).where(inArray(tags.slug, legacyTags.removed));
    await tx.delete(tagGroups).where(and(inArray(tagGroups.slug, legacyTags.groups), sql`not exists (select 1 from tags where tags.group_id = ${tagGroups.id})`));
  });
  return true;
}

/** Category slugs a reference tag applies to ([] = every category), or null when it isn't a reference tag. */
function categoryScopeOf(tagSlug: string): string[] | null {
  const groups = referenceGroups.filter((g) => g.tags.some((t) => t.slug === tagSlug) || referenceGroups.some((h) => h.tags.some((t) => t.slug === tagSlug && t.alsoIn?.includes(g.slug))));
  if (!groups.length) return null;
  if (groups.some((g) => !g.categories?.length)) return [];
  return [...new Set(groups.flatMap((g) => g.categories ?? []))];
}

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
        sortOrder: i + 1, // density rank
      })),
    )
    .onConflictDoNothing({ target: destinations.slug })
    .returning({ id: destinations.id });

  const insertedCategories = await db
    .insert(categories)
    .values(referenceCategories.map((c, i) => ({ slug: c.slug, name: c.name, plural: c.plural, icon: c.icon, sortOrder: i })))
    .onConflictDoNothing({ target: categories.slug })
    .returning({ id: categories.id });

  const tagResult = await seedTags();

  console.log(
    `Reference data: ${insertedDestinations.length} of ${referenceDestinations.length} destinations, ` +
      `${insertedCategories.length} of ${referenceCategories.length} categories, ${tagResult.groups} of ${referenceGroups.length} tag groups and ` +
      `${tagResult.tags} of ${tagResult.totalTags} tags inserted (existing rows left untouched), ${tagResult.icons} missing tag icons filled.` +
      (tagResult.converted ? " Converted the first tag list to the new groups." : ""),
  );
}

seed()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => client.end());
