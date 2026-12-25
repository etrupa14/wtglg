import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { auditLog, categories, destinations, places, user } from "@/db/schema";
import type { Staff } from "@/lib/auth/session";

const { revalidatePath, revalidateTag, current } = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  current: { staff: null as unknown },
}));
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag, cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/auth/session", async () => {
  const { can, canAnywhere } = await import("@/lib/permissions");
  const get = () => current.staff as Staff;
  return {
    requireStaff: async () => get(),
    requireCan: async (action: Parameters<typeof can>[1], target: Parameters<typeof can>[2]) => {
      if (!can(get(), action, target)) throw new Error("NEXT_NOT_FOUND");
      return get();
    },
    requireCanAnywhere: async (action: Parameters<typeof can>[1]) => {
      if (!canAnywhere(get(), action)) throw new Error("NEXT_NOT_FOUND");
      return get();
    },
  };
});

import { db } from "@/db";
import { checkDuplicates, createPlaceAction, mergePlaceAction, placeStatusAction, searchMergeTargets, updatePlaceAction } from "./actions";

const run = randomUUID().slice(0, 8);
const staffId = `staff-act-${run}`;
let destA: string;
let destB: string;
let categoryId: string;
const made = new Set<string>();

const setStaff = (role: "admin" | "moderator", scopes: string[] = []) => {
  current.staff = { id: staffId, name: "T", email: "t@example.test", role, status: "active", scopedDestinationIds: scopes } satisfies Staff;
};
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
const placeForm = (dest: string, name: string, over: Record<string, string> = {}) =>
  form({ destinationId: dest, categoryId, name, lat: "9.7869", lng: "126.1563", ...over });
/** Runs an action that ends in redirect(); returns where it went. */
async function redirected(p: Promise<unknown>): Promise<string> {
  const err = await p.then(() => null, (e) => e);
  expect(err?.message).toBe("NEXT_REDIRECT");
  return err.to as string;
}
const idFrom = (to: string) => to.split("/")[3].split("?")[0];

beforeAll(async () => {
  await db.insert(user).values({ id: staffId, name: "Act Staff", email: `${staffId}@example.test`, status: "active" });
  const [a, b] = await db
    .insert(destinations)
    .values([
      { slug: `act-a-${run}`, name: "Act A", kind: "area", province: "T", islandGroup: "Visayas", center: { x: 126.15, y: 9.78 } },
      { slug: `act-b-${run}`, name: "Act B", kind: "area", province: "T", islandGroup: "Visayas", center: { x: 120, y: 15 } },
    ])
    .returning();
  destA = a.id;
  destB = b.id;
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `act-cat-${run}`, name: "Act", plural: "Acts" }).returning({ id: categories.id });
});
beforeEach(() => setStaff("admin"));
afterAll(async () => {
  const ids = [...made];
  if (ids.length) {
    await db.delete(auditLog).where(inArray(auditLog.entityId, ids));
    await db.delete(places).where(inArray(places.id, ids));
  }
  await db.delete(destinations).where(inArray(destinations.id, [destA, destB]));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(user).where(eq(user.id, staffId));
});

async function create(dest: string, name: string, over: Record<string, string> = {}) {
  const to = await redirected(createPlaceAction({}, placeForm(dest, name, over)));
  const id = idFrom(to);
  made.add(id);
  return { id, to };
}

describe("createPlaceAction", () => {
  it("saves as pending and goes to the detail page; approve intent publishes", async () => {
    const pending = await create(destA, "Action Pending", { intent: "pending" });
    expect(pending.to).toMatch(/\?saved=created$/);
    expect((await db.select().from(places).where(eq(places.id, pending.id)))[0].status).toBe("pending");
    const live = await create(destA, "Action Live", { intent: "approve", lat: "9.9" });
    expect((await db.select().from(places).where(eq(places.id, live.id)))[0].status).toBe("approved");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/places");
  });

  it("accepts a pasted 'lat, lng' pair", async () => {
    const { id } = await create(destA, "Pasted Pair", { lat: "9.5, 126.5", lng: "" });
    expect((await db.select().from(places).where(eq(places.id, id)))[0].location).toEqual({ x: 126.5, y: 9.5 });
  });

  it("returns field errors and keeps the values for invalid input", async () => {
    const r = await createPlaceAction({}, placeForm(destA, " ", { lat: "x" }));
    expect(r.fieldErrors).toMatchObject({ name: expect.any(String), lat: expect.any(String) });
    expect(r.values?.lat).toBe("x");
  });

  it("names the existing place when an identifier is taken, on the right field", async () => {
    await create(destA, "Owner Of Phone", { phone: "0917 555 0001", lat: "9.1" });
    const r = await createPlaceAction({}, placeForm(destA, "Second Try", { phone: "0917 555 0001", lat: "9.2" }));
    expect(r.error).toContain("Owner Of Phone");
    expect(r.fieldErrors?.phone).toContain("Owner Of Phone");
  });

  it("refuses a destination outside a scoped moderator's scope", async () => {
    setStaff("moderator", [destA]);
    await expect(createPlaceAction({}, placeForm(destB, "Out Of Scope"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await db.select().from(places).where(eq(places.name, "Out Of Scope"))).toHaveLength(0);
    setStaff("moderator", [destA]);
    expect((await create(destA, "In Scope", { lat: "9.3" })).id).toBeTruthy();
  });
});

describe("checkDuplicates", () => {
  it("returns candidates with reasons and flags identifier collisions", async () => {
    const owner = await create(destA, "Dup Cafe Check", { phone: "0917 555 0002", lat: "9.4" });
    const r = await checkDuplicates({ name: "Dup Cafe Check", lat: 9.4, lng: 126.1563, destinationId: destA, phone: "0917 555 0002" });
    expect(r.ok && r.matches[0]).toMatchObject({ id: owner.id, sameIdentifier: true, canOpen: true, destinationName: "Act A" });
    expect(await checkDuplicates({ name: "x", lat: 1, lng: 1 })).toEqual({ ok: false });
  });
});

describe("updatePlaceAction and status actions", () => {
  it("edits, rejects a bad edit, and refuses another destination", async () => {
    const { id } = await create(destA, "Edit Me", { lat: "9.45" });
    const edit = (o: Record<string, string>) => updatePlaceAction({}, form({ id, categoryId, name: "Edit Me", lat: "9.45", lng: "126.1563", ...o }));
    expect(await redirected(edit({ tip: "Cash only" }))).toBe(`/admin/places/${id}?saved=saved`);
    expect((await db.select().from(places).where(eq(places.id, id)))[0].tip).toBe("Cash only");
    expect((await edit({ lat: "999" })).fieldErrors?.lat).toBeTruthy();
    setStaff("moderator", [destB]);
    await expect(edit({ tip: "hack" })).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await db.select().from(places).where(eq(places.id, id)))[0].tip).toBe("Cash only");
  });

  it("walks pending -> rejected (note required) -> pending -> approved -> hidden -> approved", async () => {
    const { id } = await create(destA, "Status Walk", { lat: "9.46" });
    const act = (intent: string, note = "") => placeStatusAction({}, form({ id, intent, note }));
    expect((await act("reject")).fieldErrors?.note).toBeTruthy();
    await redirected(act("reject", "not a real place"));
    await redirected(act("reopen"));
    await redirected(act("approve"));
    await redirected(act("hide", "closed"));
    expect((await db.select().from(places).where(eq(places.id, id)))[0].status).toBe("hidden");
    await redirected(act("unhide"));
    expect((await db.select().from(places).where(eq(places.id, id)))[0].status).toBe("approved");
    const r = await act("reject", "too late");
    expect(r.error).toMatch(/pending/);
    expect((await act("explode")).fieldErrors).toBeDefined();
  });

  it("denies status changes to a moderator scoped elsewhere", async () => {
    const { id } = await create(destA, "Scoped Status", { lat: "9.47" });
    setStaff("moderator", [destB]);
    await expect(placeStatusAction({}, form({ id, intent: "approve" }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await db.select().from(places).where(eq(places.id, id)))[0].status).toBe("pending");
  });
});

describe("merge", () => {
  it("merges, redirecting to the survivor; checks both destinations", async () => {
    const a = await create(destA, "Merge Src", { lat: "9.48" });
    const b = await create(destA, "Merge Dst", { lat: "9.49" });
    const c = await create(destB, "Merge Other Dest", { lat: "15.1", lng: "120.1" });
    setStaff("moderator", [destA]);
    await expect(mergePlaceAction({}, form({ id: a.id, targetId: c.id }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await mergePlaceAction({}, form({ id: a.id, targetId: "nope" }))).fieldErrors?.targetId).toBeTruthy();
    expect(await redirected(mergePlaceAction({}, form({ id: a.id, targetId: b.id })))).toBe(`/admin/places/${b.id}?saved=merged`);
    expect((await db.select().from(places).where(eq(places.id, a.id)))[0]).toMatchObject({ status: "merged", mergedIntoId: b.id });
  });

  it("searches only places the staff member can act on, excluding self, merged and rejected", async () => {
    const a = await create(destA, "Findable Alpha", { lat: "9.51" });
    await create(destB, "Findable Beta", { lat: "15.2", lng: "120.2" });
    const gone = await create(destA, "Findable Gone", { lat: "9.52" });
    await placeStatusAction({}, form({ id: gone.id, intent: "reject", note: "x" })).catch(() => undefined);
    setStaff("moderator", [destA]);
    expect((await searchMergeTargets("findable", "00000000-0000-4000-8000-000000000000")).map((r) => r.name)).toEqual(["Findable Alpha"]);
    expect(await searchMergeTargets("findable", a.id)).toEqual([]);
    expect(await searchMergeTargets("f", a.id)).toEqual([]);
    setStaff("admin");
    expect((await searchMergeTargets("findable%", a.id))).toEqual([]); // LIKE wildcards are literal
  });
});
