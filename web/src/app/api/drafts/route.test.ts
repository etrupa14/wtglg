import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
import { db } from "@/db";
import { auditLog, categories, destinations, places } from "@/db/schema";
import { POST } from "./route";

const KEY = "k".repeat(40);
const run = randomUUID().slice(0, 8);
const city = `drafts-${run}`;
let cityId = "";
let ip = 0;

const send = (body: unknown, key: string | null = KEY) => {
  const json = JSON.stringify(body);
  return POST(new Request("http://x/api/drafts", {
    method: "POST",
    headers: { "content-length": String(json.length), "x-forwarded-for": `10.9.0.${++ip}`, ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: json,
  }));
};
const place = (over = {}) => ({ name: `Linear Park ${run}`, city, category: "sports", location: "14.5561, 121.0701", description: "Bring a ball.", ...over });
const saved = () => db.select().from(places).where(eq(places.destinationId, cityId));

beforeAll(async () => {
  const [row] = await db.insert(destinations).values({ slug: city, name: "Drafts City", kind: "city", province: "Metro Manila", islandGroup: "Luzon", center: { x: 121.07, y: 14.55 }, isActive: true }).returning();
  cityId = row.id;
  expect(await db.select().from(categories).where(eq(categories.slug, "sports"))).toHaveLength(1);
});
beforeEach(() => { vi.stubEnv("DRAFTS_KEY", KEY); });
afterAll(async () => {
  vi.unstubAllEnvs();
  const ids = (await saved()).map((p) => p.id);
  if (ids.length) {
    await db.delete(auditLog).where(inArray(auditLog.entityId, ids));
    await db.delete(places).where(inArray(places.id, ids));
  }
  await db.delete(destinations).where(eq(destinations.id, cityId));
});

describe("POST /api/drafts", () => {
  it("doesn't exist without the right key, or when no safe key is set", async () => {
    expect((await send({ places: [place()] }, null)).status).toBe(404);
    expect((await send({ places: [place()] }, "wrong")).status).toBe(404);
    vi.stubEnv("DRAFTS_KEY", "");
    expect((await send({ places: [place()] }, "")).status).toBe(404);
    vi.stubEnv("DRAFTS_KEY", "short");
    expect((await send({ places: [place()] }, "short")).status).toBe(404);
    expect(await saved()).toHaveLength(0);
  });

  it("refuses anything that would publish or verify a place", async () => {
    for (const extra of [{ status: "approved" }, { approve: true }, { authorVerified: true }]) expect((await send({ places: [place(extra)] })).status).toBe(400);
    expect(await saved()).toHaveLength(0);
  });

  it("saves an unpublished, unverified draft, skips a copy of it, and says what's wrong with the rest", async () => {
    const res = await send({ places: [place(), place(), place({ name: "Nowhere", city: "atlantis" }), place({ name: "No pin", location: "near the church" }), place({ name: "Far Gym", location: "14.60, 121.10", tags: ["no-such-tag"] })] });
    expect(res.status).toBe(200);
    const { results } = await res.json();
    expect(results.map((r: { ok: boolean }) => r.ok)).toEqual([true, false, false, false, false]);
    expect(results[1].reason).toMatch(/already there/);
    const rows = await saved();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "pending", publishedAt: null, verifiedAt: null, createdById: null, location: { x: 121.0701, y: 14.5561 } });
  });

  it("stops guessing after a few tries from one address", async () => {
    const guess = () => POST(new Request("http://x/api/drafts", { method: "POST", headers: { "x-forwarded-for": "10.8.0.1", authorization: "Bearer nope" } }));
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await guess()).status);
    expect(codes.at(9)).toBe(404);
    expect(codes.at(10)).toBe(429);
  });
});
