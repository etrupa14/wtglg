import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { categories, destinations, placeTags, places, submissions, tagGroups, tags } from "@/db/schema";

/**
 * Migration 0010 (four categories). Runs the SQL against the test database inside a transaction that is always rolled
 * back: first a database that still looks like before (a café with tags, an Outdoors group, Chain also in Kitchen, a
 * pending suggestion naming the café), then the migration, then the checks. A fresh database is covered by applying
 * every migration from scratch (see docs/domains/places/data-flow.md).
 */
const RETIRED = ["cafe", "bar", "beach", "viewpoint", "nature", "tour", "sights", "stay", "shopping"];
const migration = readFileSync(new URL("../../drizzle/0010_four_categories.sql", import.meta.url), "utf8");
const statements = migration
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .filter((s) => s.replace(/--.*$/gm, "").trim());

class Rollback extends Error {}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function inRolledBackTx(work: (tx: Tx) => Promise<void>) {
  await expect(
    db.transaction(async (tx) => {
      await work(tx);
      throw new Rollback();
    }),
  ).rejects.toBeInstanceOf(Rollback);
}

const run = async (tx: Tx) => {
  for (const s of statements) await tx.execute(sql.raw(s));
};

describe("migration 0010: four categories", () => {
  it("is in the journal, after 0009", () => {
    const journal = JSON.parse(readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")) as { entries: { idx: number; tag: string }[] };
    expect(journal.entries.find((e) => e.tag === "0010_four_categories")?.idx).toBe(10);
  });

  it("moves places to food, retires groups and categories, rescopes the food and gig groups", async () => {
    await inRolledBackTx(async (tx) => {
      // Before: a database still on the old categories.
      const [cafe] = await tx.insert(categories).values({ slug: "cafe", name: "Café", plural: "Cafés" }).onConflictDoNothing().returning();
      const cafeId = cafe?.id ?? (await tx.select().from(categories).where(eq(categories.slug, "cafe")))[0].id;
      const [dest] = await tx
        .insert(destinations)
        .values({ slug: `mig-${randomUUID().slice(0, 8)}`, name: "Mig", kind: "area", province: "T", islandGroup: "Luzon", center: { x: 121, y: 14 } })
        .returning();
      const [place] = await tx
        .insert(places)
        .values({ slug: "old-cafe", destinationId: dest.id, categoryId: cafeId, name: "Old Cafe", nameNormalized: "old", location: { x: 121, y: 14 } })
        .returning();
      const [outdoors] = await tx.insert(tagGroups).values({ slug: "outdoors", label: "Outdoors", categoryIds: [cafeId] }).returning();
      const [surf] = await tx.insert(tags).values({ slug: `surf-${randomUUID().slice(0, 6)}`, label: "Surf", groupId: outdoors.id }).returning();
      const [coffee] = await tx.select().from(tagGroups).where(eq(tagGroups.slug, "coffee-craft"));
      const [kitchen] = await tx.select().from(tagGroups).where(eq(tagGroups.slug, "kitchen"));
      await tx.update(tagGroups).set({ categoryIds: [cafeId] }).where(eq(tagGroups.id, coffee.id));
      const [specialty] = await tx.select().from(tags).where(eq(tags.slug, "specialty-coffee"));
      await tx.update(tags).set({ alsoInGroupIds: [kitchen.id, outdoors.id] }).where(eq(tags.slug, "chain"));
      const [customGroup] = await tx.insert(tagGroups).values({ slug: `custom-${randomUUID().slice(0, 6)}`, label: "Custom", categoryIds: [cafeId] }).returning();
      const [everyGroup] = await tx.insert(tagGroups).values({ slug: `every-${randomUUID().slice(0, 6)}`, label: "Every" }).returning();
      await tx.insert(placeTags).values([
        { placeId: place.id, tagId: surf.id },
        { placeId: place.id, tagId: specialty.id },
      ]);
      const [sub] = await tx
        .insert(submissions)
        .values({ kind: "new_place", origin: "community", payload: { name: "New", categoryId: cafeId } })
        .returning();

      await run(tx);
      // Re-runnable: a second pass changes nothing that matters.
      await run(tx);

      const cats = await tx.select().from(categories).where(inArray(categories.slug, ["food", "sports", "clothing", "events", ...RETIRED]));
      expect(cats.map((c) => [c.slug, c.name, c.plural, c.icon, c.sortOrder]).sort((a, b) => Number(a[4]) - Number(b[4]))).toEqual([
        ["food", "Food", "Food", "utensils", 0],
        ["sports", "Sports", "Courts & gyms", "dumbbell", 1],
        ["clothing", "Clothing", "Clothing shops", "shirt", 2],
        ["events", "Gigs & events", "Gig spots", "mic-vocal", 3],
      ]);
      const id = Object.fromEntries(cats.map((c) => [c.slug, c.id]));

      expect((await tx.select().from(places).where(eq(places.id, place.id)))[0].categoryId).toBe(id.food);
      // The Outdoors pick is gone, the coffee one stays (Coffee & craft is Food now).
      const left = await tx.select({ tagId: placeTags.tagId }).from(placeTags).where(eq(placeTags.placeId, place.id));
      expect(left.map((r) => r.tagId)).toEqual([specialty.id]);
      expect(await tx.select().from(tagGroups).where(eq(tagGroups.slug, "outdoors"))).toEqual([]);
      expect(await tx.select().from(tags).where(eq(tags.id, surf.id))).toEqual([]);

      const scope = async (gid: string) => (await tx.select().from(tagGroups).where(eq(tagGroups.id, gid)))[0].categoryIds;
      expect(await scope(coffee.id)).toEqual([id.food]);
      expect(await scope(kitchen.id)).toEqual([id.food]);
      const [drinks] = await tx.select().from(tagGroups).where(eq(tagGroups.slug, "drinks"));
      expect(drinks.categoryIds).toEqual([id.food, id.events]);
      expect(await scope(customGroup.id)).toEqual([id.food]);
      expect(await scope(everyGroup.id)).toEqual([]);

      expect((await tx.select().from(tags).where(eq(tags.slug, "chain")))[0].alsoInGroupIds).toEqual([]);
      expect((await tx.select().from(submissions).where(eq(submissions.id, sub.id)))[0].payload).toMatchObject({ categoryId: id.food });
    });
  });
});
