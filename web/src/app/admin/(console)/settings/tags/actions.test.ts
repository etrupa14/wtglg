import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray, like } from "drizzle-orm";
import { auditLog, categories, destinations, placeTags, places, tagGroups, tags } from "@/db/schema";
import type { Staff } from "@/lib/auth/session";

const { revalidatePath, revalidateTag, current } = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  current: { staff: null as unknown },
}));
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag, cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/auth/session", async () => {
  const { can } = await import("@/lib/permissions");
  return {
    requireCan: async (action: Parameters<typeof can>[1], target: Parameters<typeof can>[2]) => {
      if (!can(current.staff as Staff, action, target)) throw new Error("NEXT_NOT_FOUND");
      return current.staff as Staff;
    },
  };
});

import { db } from "@/db";
import { createTag, createTagGroup, moveTag, renameTag, setTagActive, updateTagGroup } from "./actions";
import { slugFromLabel } from "./slug";

const run = randomUUID().slice(0, 8);
const staffId = `staff-tags-${run}`;
const setStaff = (role: "admin" | "moderator") => {
  current.staff = { id: staffId, name: "T", email: "t@example.test", role, status: "active", scopedDestinationIds: [] } satisfies Staff;
};
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
const label = (s: string) => `${s} ${run}`;
let categoryId: string;
let destinationId: string;
const placeIds: string[] = [];

const groupBy = async (name: string) => (await db.select().from(tagGroups).where(eq(tagGroups.label, label(name))))[0];
const tagBy = async (name: string) => (await db.select().from(tags).where(eq(tags.label, label(name))))[0];

beforeAll(async () => {
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `tags-cat-${run}`, name: "Tags Cat", plural: "Tags Cats" }).returning({ id: categories.id });
  [{ id: destinationId }] = await db
    .insert(destinations)
    .values({ slug: `tags-dest-${run}`, name: "Tags Dest", kind: "area", province: "T", islandGroup: "Visayas", center: { x: 126, y: 9 } })
    .returning({ id: destinations.id });
});
beforeEach(() => {
  setStaff("admin");
  revalidateTag.mockClear();
});
afterAll(async () => {
  if (placeIds.length) await db.delete(places).where(inArray(places.id, placeIds));
  const groups = await db.select({ id: tagGroups.id }).from(tagGroups).where(like(tagGroups.slug, `%${run}%`));
  const groupIds = groups.map((g) => g.id);
  if (groupIds.length) {
    const tagIds = (await db.select({ id: tags.id }).from(tags).where(inArray(tags.groupId, groupIds))).map((t) => t.id);
    await db.delete(auditLog).where(inArray(auditLog.entityId, [...groupIds, ...tagIds]));
    await db.delete(tags).where(inArray(tags.groupId, groupIds));
    await db.delete(tagGroups).where(inArray(tagGroups.id, groupIds));
  }
  await db.delete(destinations).where(eq(destinations.id, destinationId));
  await db.delete(categories).where(eq(categories.id, categoryId));
});

describe("slugFromLabel", () => {
  it("makes stable, readable slugs", () => {
    expect(slugFromLabel("Pour-over / filter")).toBe("pour-over-filter");
    expect(slugFromLabel("₱ · Budget")).toBe("budget");
    expect(slugFromLabel("Matcha & tea")).toBe("matcha-and-tea");
    expect(slugFromLabel("Café Ñoño")).toBe("cafe-nono");
  });
});

describe("Settings → Tags actions", () => {
  it("are for admins only (category.manage)", async () => {
    setStaff("moderator");
    await expect(createTagGroup({}, form({ label: label("Nope") }))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(createTag({}, form({ groupId: randomUUID(), label: "x" }))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(renameTag({}, form({ id: randomUUID(), label: "x" }))).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(moveTag(randomUUID(), "up")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(setTagActive(randomUUID(), false)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(updateTagGroup({}, form({ id: randomUUID(), label: "x" }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await groupBy("Nope")).toBeUndefined();
  });

  it("creates a group with a scope and pick-one, audited, and refreshes public data", async () => {
    const r = await createTagGroup({}, form({ label: label("Kitchen"), single: "on", categoryIds: categoryId }));
    expect(r.ok).toBe(true);
    const g = await groupBy("Kitchen");
    expect(g).toMatchObject({ slug: `kitchen-${run}`, single: true, categoryIds: [categoryId] });
    expect(await db.select().from(auditLog).where(and(eq(auditLog.entityId, g.id), eq(auditLog.action, "tag_group.create")))).toHaveLength(1);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/settings/tags");
    expect(revalidateTag).toHaveBeenCalled();

    expect((await createTagGroup({}, form({ label: label("Kitchen") }))).fieldErrors?.label).toBeTruthy();
    expect((await createTagGroup({}, form({ label: "" }))).fieldErrors?.label).toBeTruthy();
    expect((await createTagGroup({}, form({ label: label("Ghost"), categoryIds: randomUUID() }))).fieldErrors?.categoryIds).toBeTruthy();
  });

  it("adds tags at the end of a group, refuses a duplicate slug, renames without changing the slug", async () => {
    await createTagGroup({}, form({ label: label("Drinks") }));
    const g = await groupBy("Drinks");
    expect((await createTag({}, form({ groupId: g.id, label: label("Craft beer") }))).ok).toBe(true);
    expect((await createTag({}, form({ groupId: g.id, label: label("Rooftop") }))).ok).toBe(true);
    const beer = await tagBy("Craft beer");
    const roof = await tagBy("Rooftop");
    expect(beer).toMatchObject({ slug: `craft-beer-${run}`, groupId: g.id, active: true });
    expect(roof.sortOrder).toBeGreaterThan(beer.sortOrder);
    expect((await createTag({}, form({ groupId: g.id, label: label("Craft Beer!") }))).fieldErrors?.label).toMatch(/Already/);

    expect((await renameTag({}, form({ id: beer.id, label: label("Craft beer on tap") }))).ok).toBe(true);
    const renamed = (await db.select().from(tags).where(eq(tags.id, beer.id)))[0];
    expect(renamed).toMatchObject({ slug: `craft-beer-${run}`, label: label("Craft beer on tap") });
    const [audit] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, beer.id), eq(auditLog.action, "tag.rename")));
    expect(audit.before).toEqual({ label: label("Craft beer") });
  });

  it("reorders within the group", async () => {
    await createTagGroup({}, form({ label: label("Order") }));
    const g = await groupBy("Order");
    for (const n of ["One", "Two", "Three"]) await createTag({}, form({ groupId: g.id, label: label(n) }));
    const three = await tagBy("Three");
    expect((await moveTag(three.id, "up")).ok).toBe(true);
    const order = async () => (await db.select().from(tags).where(eq(tags.groupId, g.id)).orderBy(tags.sortOrder)).map((t) => t.label);
    expect(await order()).toEqual([label("One"), label("Three"), label("Two")]);
    await moveTag((await tagBy("One")).id, "up"); // already first: no change
    expect(await order()).toEqual([label("One"), label("Three"), label("Two")]);
    expect((await moveTag(randomUUID(), "down")).error).toBeTruthy();
  });

  it("hides and shows a tag; places keep it", async () => {
    await createTagGroup({}, form({ label: label("Hide") }));
    const g = await groupBy("Hide");
    await createTag({}, form({ groupId: g.id, label: label("Old") }));
    const t = await tagBy("Old");
    const [p] = await db
      .insert(places)
      .values({ slug: `p-${run}`, destinationId, categoryId, name: "P", nameNormalized: "p", location: { x: 126, y: 9 } })
      .returning({ id: places.id });
    placeIds.push(p.id);
    await db.insert(placeTags).values({ placeId: p.id, tagId: t.id });

    expect((await setTagActive(t.id, false)).ok).toBe(true);
    expect((await tagBy("Old")).active).toBe(false);
    expect(await db.select().from(placeTags).where(eq(placeTags.tagId, t.id))).toHaveLength(1);
    expect(await db.select().from(auditLog).where(and(eq(auditLog.entityId, t.id), eq(auditLog.action, "tag.deactivate")))).toHaveLength(1);
    await setTagActive(t.id, true);
    expect((await tagBy("Old")).active).toBe(true);
  });

  it("edits a group, but won't make it pick-one while a place has two of its tags", async () => {
    await createTagGroup({}, form({ label: label("Edit") }));
    const g = await groupBy("Edit");
    await createTag({}, form({ groupId: g.id, label: label("E1") }));
    await createTag({}, form({ groupId: g.id, label: label("E2") }));
    const [p] = await db
      .insert(places)
      .values({ slug: `pe-${run}`, destinationId, categoryId, name: "PE", nameNormalized: "pe", location: { x: 126, y: 9 } })
      .returning({ id: places.id });
    placeIds.push(p.id);
    await db.insert(placeTags).values([
      { placeId: p.id, tagId: (await tagBy("E1")).id },
      { placeId: p.id, tagId: (await tagBy("E2")).id },
    ]);
    const crowded = await updateTagGroup({}, form({ id: g.id, label: label("Edit"), single: "on" }));
    expect(crowded.fieldErrors?.single).toBeTruthy();
    expect((await groupBy("Edit")).single).toBe(false);

    const ok = await updateTagGroup({}, form({ id: g.id, label: label("Edited"), categoryIds: categoryId }));
    expect(ok.ok).toBe(true);
    expect(await groupBy("Edited")).toMatchObject({ slug: `edit-${run}`, categoryIds: [categoryId] });
  });

  it("sets a tag's icon from the registry only, audited; \"\" = No icon; absent leaves it alone", async () => {
    await createTagGroup({}, form({ label: label("Icons") }));
    const g = await groupBy("Icons");
    await createTag({}, form({ groupId: g.id, label: label("Pour") }));
    const tag = await tagBy("Pour");
    expect(tag.icon).toBeNull();

    const bad = await renameTag({}, form({ id: tag.id, label: label("Pour"), icon: "not-an-icon" }));
    expect(bad.fieldErrors?.icon).toMatch(/Pick an icon/);
    const sneaky = await renameTag({}, form({ id: tag.id, label: label("Pour"), icon: "constructor" }));
    expect(sneaky.fieldErrors?.icon).toBeTruthy();
    expect((await tagBy("Pour")).icon).toBeNull();

    revalidateTag.mockClear();
    expect((await renameTag({}, form({ id: tag.id, label: label("Pour"), icon: "droplet" }))).ok).toBe(true);
    expect((await tagBy("Pour")).icon).toBe("droplet");
    expect(revalidateTag).toHaveBeenCalled();
    const [audit] = await db.select().from(auditLog).where(and(eq(auditLog.entityId, tag.id), eq(auditLog.action, "tag.icon")));
    expect(audit).toMatchObject({ before: { icon: null }, after: { icon: "droplet" } });

    // Renaming without an icon field keeps the icon.
    expect((await renameTag({}, form({ id: tag.id, label: label("Pour-over") }))).ok).toBe(true);
    expect((await tagBy("Pour-over")).icon).toBe("droplet");

    // "No icon" is stored as "" so the seed (which fills only null) leaves the choice alone.
    expect((await renameTag({}, form({ id: tag.id, label: label("Pour-over"), icon: "" }))).ok).toBe(true);
    expect((await tagBy("Pour-over")).icon).toBe("");
    expect(await db.select().from(auditLog).where(and(eq(auditLog.entityId, tag.id), eq(auditLog.action, "tag.icon")))).toHaveLength(2);
  });

  it("only admins may set icons", async () => {
    setStaff("moderator");
    await expect(renameTag({}, form({ id: randomUUID(), label: "x", icon: "coffee" }))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
