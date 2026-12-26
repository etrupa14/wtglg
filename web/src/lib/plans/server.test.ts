import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { categories, destinations, guests, places } from "@/db/schema";
import { db } from "@/db";
import { RateLimitedError, SHARE_TOKEN, deletePlan, getSharedPlan, listPlans, syncPlans } from "./server";

const run = randomUUID().slice(0, 8);
const slug = `plans-test-${run}`;
let destinationId: string;
let categoryId: string;
let cafe: { id: string; slug: string };
let beach: { id: string; slug: string };
let pending: { id: string; slug: string };
let otherCityId: string;
let otherCafe: { id: string; slug: string };
const otherSlug = `plans-test-b-${run}`;
const guestIds: string[] = [];

async function guest() {
  const [g] = await db.insert(guests).values({}).returning({ id: guests.id });
  guestIds.push(g.id);
  return g.id;
}

async function place(name: string, status: "approved" | "pending") {
  const [p] = await db
    .insert(places)
    .values({ slug: name.toLowerCase().replace(/\W+/g, "-"), destinationId, categoryId, name, nameNormalized: name.toLowerCase(), location: { x: 126.1, y: 9.8 }, status })
    .returning({ id: places.id, slug: places.slug });
  return p;
}

const item = (p: { id: string; slug: string }, note?: string) => ({ placeId: p.id, slug: p.slug, destinationSlug: slug, ...(note ? { note } : {}) });
const planInput = (over: Record<string, unknown> = {}) => {
  const stamp = new Date(Date.now() - 1000).toISOString();
  return { id: randomUUID(), name: "Siargao trip", destinationSlug: slug, createdAt: stamp, updatedAt: stamp, items: [], ...over };
};

beforeAll(async () => {
  const [d] = await db
    .insert(destinations)
    .values({ slug, name: "Plans Test", kind: "area", province: "Test", islandGroup: "Visayas", center: { x: 126, y: 9 }, isActive: true })
    .returning({ id: destinations.id });
  destinationId = d.id;
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `plans-cat-${run}`, name: "Cafés", plural: "Cafés" }).returning({ id: categories.id });
  cafe = await place(`Cafe ${run}`, "approved");
  beach = await place(`Beach ${run}`, "approved");
  pending = await place(`Secret ${run}`, "pending");
  const [o] = await db
    .insert(destinations)
    .values({ slug: otherSlug, name: "Plans Test B", kind: "area", province: "Test", islandGroup: "Visayas", center: { x: 126.2, y: 9.9 }, isActive: true })
    .returning({ id: destinations.id });
  otherCityId = o.id;
  [otherCafe] = await db
    .insert(places)
    .values({ slug: `other-cafe-${run}`, destinationId: otherCityId, categoryId, name: `Other Cafe ${run}`, nameNormalized: `other cafe ${run}`, location: { x: 126.2, y: 9.9 }, status: "approved" })
    .returning({ id: places.id, slug: places.slug });
});

afterAll(async () => {
  // plans and plan_items cascade from guests and places.
  if (guestIds.length) await db.delete(guests).where(inArray(guests.id, guestIds));
  await db.delete(places).where(inArray(places.destinationId, [destinationId, otherCityId]));
  await db.delete(destinations).where(inArray(destinations.id, [destinationId, otherCityId]));
  await db.delete(categories).where(eq(categories.id, categoryId));
});

describe("syncPlans", () => {
  it("stores a plan with ordered stops and notes, and gives it a share token", async () => {
    const g = await guest();
    const input = planInput({ items: [item(beach, "sunset"), item(cafe)] });
    const { plans, rejected } = await syncPlans(g, [input]);
    expect(rejected).toEqual([]);
    expect(plans).toHaveLength(1);
    expect(plans[0].id).toBe(input.id);
    expect(plans[0].destinationSlug).toBe(slug);
    expect(plans[0].items.map((i) => i.placeId)).toEqual([beach.id, cafe.id]);
    expect(plans[0].items[0]).toMatchObject({ note: "sunset", name: `Beach ${run}`, destinationSlug: slug });
    expect(plans[0].shareToken).toMatch(SHARE_TOKEN);
    expect(plans[0].shareToken!.length).toBeGreaterThanOrEqual(16);
  });

  it("keeps the share token stable across edits", async () => {
    const g = await guest();
    const input = planInput({ items: [item(cafe)] });
    const first = (await syncPlans(g, [input])).plans[0];
    const edited = { ...input, name: "Renamed", updatedAt: new Date().toISOString(), items: [item(cafe), item(beach)] };
    const second = (await syncPlans(g, [edited])).plans[0];
    expect(second.shareToken).toBe(first.shareToken);
    expect(second.name).toBe("Renamed");
    expect(second.items).toHaveLength(2);
  });

  it("resolves legacy pl_<slug> items by destination and slug, and drops duplicates", async () => {
    const g = await guest();
    const legacy = { placeId: `pl_${cafe.slug}`, slug: cafe.slug, destinationSlug: slug };
    const { plans } = await syncPlans(g, [planInput({ items: [legacy, item(cafe), item(beach)] })]);
    expect(plans[0].items.map((i) => i.placeId)).toEqual([cafe.id, beach.id]);
  });

  it("drops places that are not approved or do not exist", async () => {
    const g = await guest();
    const ghost = { placeId: randomUUID(), slug: "nowhere", destinationSlug: slug };
    const { plans } = await syncPlans(g, [planInput({ items: [item(pending), ghost, item(cafe)] })]);
    expect(plans[0].items.map((i) => i.placeId)).toEqual([cafe.id]);
  });

  it("is last-write-wins: an older client snapshot does not overwrite newer server data", async () => {
    const g = await guest();
    const t = Date.now();
    const input = planInput({ name: "New name", updatedAt: new Date(t - 1000).toISOString(), items: [item(cafe)] });
    await syncPlans(g, [input]);
    const stale = { ...input, name: "Old name", updatedAt: new Date(t - 60_000).toISOString(), items: [] };
    const { plans } = await syncPlans(g, [stale]);
    expect(plans[0].name).toBe("New name");
    expect(plans[0].items).toHaveLength(1);
  });

  it("caps client timestamps at now", async () => {
    const g = await guest();
    const future = new Date(Date.now() + 10 * 86_400_000).toISOString();
    const { plans } = await syncPlans(g, [planInput({ updatedAt: future, createdAt: future })]);
    expect(new Date(plans[0].updatedAt).getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("never touches another guest's plan and reports it as rejected", async () => {
    const owner = await guest();
    const intruder = await guest();
    const input = planInput({ name: "Mine", items: [item(cafe)] });
    await syncPlans(owner, [input]);
    const hijack = { ...input, name: "Hijacked", updatedAt: new Date().toISOString(), items: [] };
    const result = await syncPlans(intruder, [hijack]);
    expect(result.rejected).toEqual([input.id]);
    expect(result.plans).toEqual([]);
    expect((await listPlans(owner))[0]).toMatchObject({ name: "Mine" });
    expect(await deletePlan(intruder, input.id)).toBe(false);
    expect(await listPlans(owner)).toHaveLength(1);
  });

  it("skips invalid plans instead of failing", async () => {
    const g = await guest();
    const good = planInput({ items: [item(cafe)] });
    const { plans } = await syncPlans(g, [{ id: "nope" }, null, planInput({ createdAt: "yesterday" }), good]);
    expect(plans.map((p) => p.id)).toEqual([good.id]);
  });

  it("falls back to a default name when the name is blank", async () => {
    const g = await guest();
    const { plans } = await syncPlans(g, [planInput({ name: "   " })]);
    expect(plans[0].name).toBe("My plan");
  });

  it("rate-limits writes per guest", async () => {
    const g = await guest();
    for (let i = 0; i < 60; i++) await syncPlans(g, []);
    await expect(syncPlans(g, [])).rejects.toBeInstanceOf(RateLimitedError);
  });
});

describe("My places (one list across cities)", () => {
  it("stores a plan with no city holding places from two cities, and reads it back without a city", async () => {
    const g = await guest();
    const input = planInput({ name: "My places", destinationSlug: "", items: [item(cafe), { placeId: otherCafe.id, slug: otherCafe.slug, destinationSlug: otherSlug }] });
    const { plans, rejected } = await syncPlans(g, [input]);
    expect(rejected).toEqual([]);
    expect(plans[0].destinationSlug).toBe("");
    expect(plans[0].items.map((i) => i.destinationSlug)).toEqual([slug, otherSlug]);
    const [listed] = await listPlans(g);
    expect(listed).toMatchObject({ name: "My places", destinationSlug: "" });
    expect(listed.items).toHaveLength(2);
  });
  it("keeps old one-city plans as they were", async () => {
    const g = await guest();
    await syncPlans(g, [planInput({ items: [item(cafe)] })]);
    const [listed] = await listPlans(g);
    expect(listed.destinationSlug).toBe(slug);
  });
});

describe("listPlans / deletePlan", () => {
  it("lists only the guest's own plans, newest first", async () => {
    const g = await guest();
    const other = await guest();
    const t = Date.now();
    const a = planInput({ name: "A", updatedAt: new Date(t - 5000).toISOString() });
    const b = planInput({ name: "B", updatedAt: new Date(t - 2000).toISOString() });
    await syncPlans(g, [a, b]);
    await syncPlans(other, [planInput({ name: "Other" })]);
    expect((await listPlans(g)).map((p) => p.name)).toEqual(["B", "A"]);
  });

  it("hides stops whose place is no longer approved", async () => {
    const g = await guest();
    const temp = await place(`Temp ${run}`, "approved");
    await syncPlans(g, [planInput({ items: [item(temp), item(cafe)] })]);
    await db.update(places).set({ status: "hidden" }).where(eq(places.id, temp.id));
    expect((await listPlans(g))[0].items.map((i) => i.placeId)).toEqual([cafe.id]);
  });

  it("deletes the guest's plan", async () => {
    const g = await guest();
    const input = planInput();
    await syncPlans(g, [input]);
    expect(await deletePlan(g, input.id)).toBe(true);
    expect(await listPlans(g)).toEqual([]);
    expect(await deletePlan(g, "not-a-uuid")).toBe(false);
  });
});

describe("getSharedPlan", () => {
  it("returns the plan with approved places only, without any guest identity", async () => {
    const g = await guest();
    const input = planInput({ name: "Shareable", items: [item(cafe, "try the latte"), item(beach)] });
    const token = (await syncPlans(g, [input])).plans[0].shareToken!;
    await db.update(places).set({ status: "hidden" }).where(eq(places.id, beach.id));
    try {
      const shared = await getSharedPlan(token);
      expect(shared).toMatchObject({ name: "Shareable", destinationSlug: slug, destinationName: "Plans Test" });
      expect(shared!.items.map((i) => i.placeId)).toEqual([cafe.id]);
      expect(JSON.stringify(shared)).not.toContain(g);
    } finally {
      await db.update(places).set({ status: "approved" }).where(eq(places.id, beach.id));
    }
  });

  it("returns null for unknown or malformed tokens", async () => {
    expect(await getSharedPlan("short")).toBeNull();
    expect(await getSharedPlan("a".repeat(22))).toBeNull();
    expect(await getSharedPlan("../../etc/passwd")).toBeNull();
  });

  it("generates distinct, URL-safe tokens", async () => {
    const g = await guest();
    const { plans } = await syncPlans(g, [planInput(), planInput()]);
    expect(new Set(plans.map((p) => p.shareToken)).size).toBe(2);
    for (const p of plans) expect(p.shareToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});
