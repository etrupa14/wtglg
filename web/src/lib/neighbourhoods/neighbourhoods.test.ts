import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLog, categories, destinations, neighbourhoods, places, user } from "@/db/schema";
import { listNearbyPlaces } from "@/lib/data";
import type { StaffActor } from "@/lib/permissions";
import { createPlace, updatePlace } from "@/lib/places";
import { citySlugTaken } from "@/lib/slugs";
import { NeighbourhoodError, cleanAliases, createNeighbourhood, foldNeighbourhood, matchNeighbourhood, mergeNeighbourhoods, updateNeighbourhood } from ".";

const run = randomUUID().slice(0, 8);
const staffId = `staff-hood-${run}`;
const staff: StaffActor = { id: staffId, role: "admin", status: "active", scopedDestinationIds: [] };
let pasigId = "";
let makatiId = "";
let foodId = "";
const placeIds: string[] = [];
const hoodIds: string[] = [];

beforeAll(async () => {
  await db.insert(user).values({ id: staffId, name: "Hood Staff", email: `${staffId}@example.test`, status: "active" });
  const [a, b] = await db
    .insert(destinations)
    .values([
      { slug: `hood-pasig-${run}`, name: "Hood Pasig", kind: "city", province: "Metro Manila", islandGroup: "Luzon", center: { x: 121.0794, y: 14.5764 }, isActive: true },
      { slug: `hood-makati-${run}`, name: "Hood Makati", kind: "city", province: "Metro Manila", islandGroup: "Luzon", center: { x: 121.0244, y: 14.5547 }, isActive: true },
    ])
    .returning();
  pasigId = a.id;
  makatiId = b.id;
  [{ id: foodId }] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, "food"));
});

afterAll(async () => {
  const hoods = (await db.select({ id: neighbourhoods.id }).from(neighbourhoods).where(inArray(neighbourhoods.destinationId, [pasigId, makatiId]))).map((h) => h.id);
  const entityIds = [...placeIds, ...hoodIds, ...hoods];
  if (entityIds.length) await db.delete(auditLog).where(inArray(auditLog.entityId, entityIds));
  if (placeIds.length) await db.delete(places).where(inArray(places.id, placeIds));
  await db.delete(destinations).where(inArray(destinations.id, [pasigId, makatiId]));
  await db.delete(user).where(eq(user.id, staffId));
});

describe("matching free text to a neighbourhood", () => {
  const list = [{ id: "1", name: "Buting", slug: "buting", aliases: ["Butting"] }, { id: "2", name: "Kapitolyo", slug: "kapitolyo", aliases: ["Kap"] }];
  it("ignores case, accents, punctuation and 'Barangay'/'Brgy.'", () => {
    expect(foldNeighbourhood("Brgy. Búting")).toBe("buting");
    expect(matchNeighbourhood(list, "barangay buting")?.id).toBe("1");
    expect(matchNeighbourhood(list, " KAP ")?.id).toBe("2");
    expect(matchNeighbourhood(list, "Butting")?.id).toBe("1");
  });
  it("never guesses", () => {
    expect(matchNeighbourhood(list, "Kapit")).toBeNull();
    expect(matchNeighbourhood(list, "")).toBeNull();
  });
  it("cleans aliases: trimmed, no duplicates, never the name", () => {
    expect(cleanAliases(" Kap, kap ,Kapitolyo, Kapi ", "Kapitolyo")).toEqual(["Kap", "Kapi"]);
  });
});

describe("neighbourhood service", () => {
  it("creates, returns the existing one for a known name or alias, renames (slug follows) and audits", async () => {
    const buting = await createNeighbourhood({ destinationId: pasigId, name: "Buting", aliases: "Brgy. Butting" }, staff);
    hoodIds.push(buting.id);
    expect(buting).toMatchObject({ slug: "buting", aliases: ["Brgy. Butting"] });
    expect((await createNeighbourhood({ destinationId: pasigId, name: "butting" }, staff)).id).toBe(buting.id);
    const renamed = await updateNeighbourhood(buting.id, { name: "Buting Proper" }, staff);
    expect(renamed.slug).toBe("buting-proper");
    const back = await updateNeighbourhood(buting.id, { name: "Buting" }, staff);
    expect(back.slug).toBe("buting");
    const audits = await db.select({ action: auditLog.action }).from(auditLog).where(eq(auditLog.entityId, buting.id));
    expect(audits.map((a) => a.action)).toEqual(expect.arrayContaining(["neighbourhood.create", "neighbourhood.update"]));
  });

  it("keeps one URL space per city: topics are reserved, places and neighbourhoods never share a slug", async () => {
    const coffee = await createNeighbourhood({ destinationId: pasigId, name: "Coffee" }, staff);
    expect(coffee.slug).not.toBe("coffee");
    expect(await citySlugTaken(db, pasigId, "coffee")).toBe(true);
    expect(await citySlugTaken(db, pasigId, "buting")).toBe(true);
    // A place called Buting can't take /<city>/buting.
    const place = await createPlace({ destinationId: pasigId, categoryId: foodId, name: "Buting", lat: 14.5543, lng: 121.0666 }, { type: "staff", staff });
    placeIds.push(place.id);
    expect(place.slug).not.toBe("buting");
  });

  it("the place service matches suggestion/import area text by name or alias, and an explicit pick must be in the city", async () => {
    const [buting] = await db.select().from(neighbourhoods).where(and(eq(neighbourhoods.destinationId, pasigId), eq(neighbourhoods.slug, "buting")));
    const p = await createPlace({ destinationId: pasigId, categoryId: foodId, name: `Alias Cafe ${run}`, area: "Brgy. Butting", lat: 14.5544, lng: 121.0667 }, { type: "staff", staff });
    placeIds.push(p.id);
    expect(p).toMatchObject({ neighbourhoodId: buting.id, area: "" });
    const q = await createPlace({ destinationId: pasigId, categoryId: foodId, name: `Unknown Area ${run}`, area: "Somewhere New", lat: 14.5545, lng: 121.0668 }, { type: "staff", staff });
    placeIds.push(q.id);
    expect(q).toMatchObject({ neighbourhoodId: null, area: "Somewhere New" });
    const [other] = await db.insert(neighbourhoods).values({ destinationId: makatiId, name: "Poblacion", slug: "poblacion" }).returning();
    await expect(updatePlace(q.id, { neighbourhoodId: other.id }, staff)).rejects.toBeInstanceOf(NeighbourhoodError);
  });

  it("merges: places move over and the old name becomes an alias", async () => {
    const [buting] = await db.select().from(neighbourhoods).where(and(eq(neighbourhoods.destinationId, pasigId), eq(neighbourhoods.slug, "buting")));
    const dupe = await createNeighbourhood({ destinationId: pasigId, name: "Buting East" }, staff);
    const p = await createPlace({ destinationId: pasigId, categoryId: foodId, name: `East Spot ${run}`, lat: 14.5546, lng: 121.0669, neighbourhoodId: dupe.id }, { type: "staff", staff });
    placeIds.push(p.id);
    const kept = await mergeNeighbourhoods(dupe.id, buting.id, staff);
    expect(kept.aliases).toContain("Buting East");
    expect((await db.select({ n: places.neighbourhoodId }).from(places).where(eq(places.id, p.id)))[0].n).toBe(buting.id);
    expect(await db.select().from(neighbourhoods).where(eq(neighbourhoods.id, dupe.id))).toEqual([]);
    hoodIds.push(dupe.id);
  });

  it("refuses staff scoped to another city", async () => {
    const scoped: StaffActor = { ...staff, role: "moderator", scopedDestinationIds: [makatiId] };
    await expect(createNeighbourhood({ destinationId: pasigId, name: "Nope" }, scoped)).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("What's next across city lines", () => {
  it("lists nearby approved places nearest first, including the next city over", async () => {
    // A cafe in Pasig near the Makati border, and one just over the line in Makati.
    const [pasigCafe, makatiBar] = await Promise.all([
      createPlace({ destinationId: pasigId, categoryId: foodId, name: `Border Cafe ${run}`, lat: 14.5600, lng: 121.0500 }, { type: "staff", staff, approve: true }),
      createPlace({ destinationId: makatiId, categoryId: foodId, name: `Over The Line ${run}`, lat: 14.5610, lng: 121.0450 }, { type: "staff", staff, approve: true }),
    ]);
    placeIds.push(pasigCafe.id, makatiBar.id);
    const near = await listNearbyPlaces({ lat: 14.5600, lng: 121.0500 }, { radiusKm: 2, excludeId: pasigCafe.id });
    const mine = near.filter((n) => [makatiBar.id].includes(n.place.id));
    expect(mine).toHaveLength(1);
    expect(mine[0].place.destinationSlug).toBe(`hood-makati-${run}`);
    expect(mine[0].km).toBeGreaterThan(0.3);
    expect(mine[0].km).toBeLessThan(1);
    expect(near.map((n) => n.place.id)).not.toContain(pasigCafe.id);
    const kms = near.map((n) => n.km);
    expect([...kms].sort((x, y) => x - y)).toEqual(kms);
  });
});

describe("migration 0013: areas become neighbourhoods", () => {
  const statements = readFileSync(new URL("../../../drizzle/0013_neighbourhoods_from_area.sql", import.meta.url), "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter((s) => s.replace(/--.*$/gm, "").trim());
  class Rollback extends Error {}

  it("creates one neighbourhood per area (case and accents ignored), links places, clears area, avoids clashes, and re-runs cleanly", async () => {
    await expect(
      db.transaction(async (tx) => {
        const [d] = await tx.insert(destinations).values({ slug: `mig13-${run}`, name: "Mig", kind: "city", province: "T", islandGroup: "Luzon", center: { x: 121, y: 14 } }).returning();
        const mk = (name: string, slug: string, area: string) =>
          tx.insert(places).values({ slug, destinationId: d.id, categoryId: foodId, name, nameNormalized: name.toLowerCase(), location: { x: 121, y: 14 }, area }).returning();
        const [[a], [b], [c], [e]] = await Promise.all([mk("A", "a", "Kapitolyo"), mk("B", "b", " kapitolyo "), mk("C", "c", "Coffee"), mk("Kap", "kap", "Kap")]);
        const runAll = async () => { for (const s of statements) await tx.execute(sql.raw(s)); };
        await runAll();
        await runAll(); // idempotent
        const hoods = await tx.select().from(neighbourhoods).where(eq(neighbourhoods.destinationId, d.id));
        expect(hoods.map((h) => h.slug).sort()).toEqual(["coffee-area", "kap-area", "kapitolyo"]);
        const rows = await tx.select().from(places).where(or(eq(places.id, a.id), eq(places.id, b.id), eq(places.id, c.id), eq(places.id, e.id)));
        const kap = hoods.find((h) => h.slug === "kapitolyo")!;
        expect(rows.filter((r) => r.neighbourhoodId === kap.id)).toHaveLength(2);
        expect(rows.every((r) => r.area === "" && r.neighbourhoodId)).toBe(true);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);
  });

  it("is in the journal after 0012", () => {
    const journal = JSON.parse(readFileSync(new URL("../../../drizzle/meta/_journal.json", import.meta.url), "utf8")) as { entries: { idx: number; tag: string }[] };
    expect(journal.entries.find((e) => e.tag === "0013_neighbourhoods_from_area")?.idx).toBe(13);
    expect(journal.entries.find((e) => e.tag === "0012_neighbourhoods_seo")?.idx).toBe(12);
  });
});
