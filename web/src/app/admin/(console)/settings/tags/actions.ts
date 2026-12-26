"use server";

import { revalidatePath } from "next/cache";
import { asc, count, eq, gt, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories, destinations, placeTags, tagGroups, tags } from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { requireCan } from "@/lib/auth/session";
import { revalidatePublicData } from "@/lib/data";
import { isTagIconKey } from "@/lib/tag-icons";
import { failed, invalid, isUniqueViolation, type ActionState } from "../../../_lib/form";
import { slugFromLabel } from "./slug";

/**
 * Settings → Tags: groups and their tags. Admins (category.manage) add tags, rename them (the slug never changes, so
 * links, filters and backups keep working), reorder them, hide or show them, and create or edit groups.
 */

const PAGE = "/admin/settings/tags";

const label = z.string().trim().min(1, "Give it a name.").max(40, "Keep it under 40 characters.");
const id = z.uuid("Reload the page and try again.");
const flag = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
const idList = z
  .string()
  .default("")
  .transform((s) => [...new Set(s.split(",").map((x) => x.trim()).filter(Boolean))])
  .pipe(z.array(z.uuid("Pick categories from the list.")).max(50));

const groupSchema = z.object({ label, single: flag, categoryIds: idList });
const editGroupSchema = groupSchema.extend({ id });
const newTagSchema = z.object({ groupId: id, label });
/** A tag's icon: a key of the registry, or "" for "No icon". Absent = leave it as it is. */
const icon = z
  .string()
  .trim()
  .refine((v) => v === "" || isTagIconKey(v), "Pick an icon from the list.")
  .optional();
const renameSchema = z.object({ id, label, icon });

const staffAudit = (staffId: string) => ({ type: "staff" as const, id: staffId });

/** Labels show on every place page and in the city filters: refresh them all. */
async function refresh() {
  revalidatePath(PAGE);
  const rows = await db.select({ slug: destinations.slug }).from(destinations);
  revalidatePublicData(rows.map((r) => r.slug));
}

async function unknownCategories(ids: string[]) {
  if (!ids.length) return false;
  const rows = await db.select({ id: categories.id }).from(categories).where(inArray(categories.id, ids));
  return rows.length !== ids.length;
}

// ---------------------------------------------------------------- groups

export async function createTagGroup(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireCan("category.manage");
  const parsed = groupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { label: name, single, categoryIds } = parsed.data;
  if (await unknownCategories(categoryIds)) return failed("A category no longer exists. Reload the page.", formData, { categoryIds: "Pick categories from the list." });
  const slug = slugFromLabel(name);
  if (!slug) return failed("Use letters or numbers in the name.", formData, { label: "Use letters or numbers." });

  try {
    await db.transaction(async (tx) => {
      const [{ last }] = await tx.select({ last: max(tagGroups.sortOrder) }).from(tagGroups);
      const [created] = await tx
        .insert(tagGroups)
        .values({ slug, label: name, single, categoryIds, sortOrder: (last ?? -1) + 1 })
        .returning();
      await writeAudit(tx, { actor: staffAudit(staff.id), action: "tag_group.create", entityType: "tag_group", entityId: created.id, after: created });
    });
  } catch (err) {
    if (isUniqueViolation(err)) return failed("There's already a group with this name.", formData, { label: "Already used by another group." });
    throw err;
  }
  await refresh();
  return { ok: true, message: `Created ${name}.` };
}

export async function updateTagGroup(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireCan("category.manage");
  const parsed = editGroupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { id: groupId, label: name, single, categoryIds } = parsed.data;
  if (await unknownCategories(categoryIds)) return failed("A category no longer exists. Reload the page.", formData, { categoryIds: "Pick categories from the list." });

  const result = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(tagGroups).where(eq(tagGroups.id, groupId)).for("update");
    if (!before) return "missing" as const;
    if (single && !before.single) {
      // Pick-one: refuse while a place has two or more of the group's tags.
      const [crowded] = await tx
        .select({ placeId: placeTags.placeId })
        .from(placeTags)
        .innerJoin(tags, eq(tags.id, placeTags.tagId))
        .where(eq(tags.groupId, groupId))
        .groupBy(placeTags.placeId)
        .having(gt(count(), 1))
        .limit(1);
      if (crowded) return "crowded" as const;
    }
    const [after] = await tx.update(tagGroups).set({ label: name, single, categoryIds }).where(eq(tagGroups.id, groupId)).returning();
    await writeAudit(tx, {
      actor: staffAudit(staff.id), action: "tag_group.update", entityType: "tag_group", entityId: groupId,
      before: { label: before.label, single: before.single, categoryIds: before.categoryIds },
      after: { label: after.label, single: after.single, categoryIds: after.categoryIds },
    });
    return "ok" as const;
  });
  if (result === "missing") return failed("That group no longer exists.", formData);
  if (result === "crowded") return failed("Some places have more than one of these tags.", formData, { single: "Some places have more than one of these tags: fix them first." });
  await refresh();
  return { ok: true, message: `Saved ${name}.` };
}

// ---------------------------------------------------------------- tags

export async function createTag(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireCan("category.manage");
  const parsed = newTagSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { groupId, label: name } = parsed.data;
  const slug = slugFromLabel(name);
  if (!slug) return failed("Use letters or numbers in the name.", formData, { label: "Use letters or numbers." });

  try {
    const done = await db.transaction(async (tx) => {
      const [group] = await tx.select({ id: tagGroups.id }).from(tagGroups).where(eq(tagGroups.id, groupId));
      if (!group) return false;
      const [{ last }] = await tx.select({ last: max(tags.sortOrder) }).from(tags).where(eq(tags.groupId, groupId));
      const [created] = await tx.insert(tags).values({ slug, label: name, groupId, sortOrder: (last ?? -1) + 1 }).returning();
      await writeAudit(tx, { actor: staffAudit(staff.id), action: "tag.create", entityType: "tag", entityId: created.id, after: { slug, label: name, groupId } });
      return true;
    });
    if (!done) return failed("That group no longer exists.", formData);
  } catch (err) {
    if (isUniqueViolation(err)) return failed(`A tag called “${slug}” already exists.`, formData, { label: "Already a tag (maybe hidden, in another group)." });
    throw err;
  }
  await refresh();
  return { ok: true, message: `Added ${name}.` };
}

/**
 * Edits a tag: its label (the slug never changes) and, when the form sends one, its icon (a registry key, or "" for
 * "No icon", which the seed then leaves alone). Each change is audited on its own (tag.rename, tag.icon).
 */
export async function renameTag(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireCan("category.manage");
  const parsed = renameSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { id: tagId, label: name, icon: nextIcon } = parsed.data;
  const found = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(tags).where(eq(tags.id, tagId)).for("update");
    if (!before) return false;
    const renamed = before.label !== name;
    const iconChanged = nextIcon !== undefined && nextIcon !== (before.icon ?? null);
    if (!renamed && !iconChanged) return true;
    await tx
      .update(tags)
      .set({ ...(renamed ? { label: name } : {}), ...(iconChanged ? { icon: nextIcon } : {}), updatedAt: new Date() })
      .where(eq(tags.id, tagId));
    if (renamed) await writeAudit(tx, { actor: staffAudit(staff.id), action: "tag.rename", entityType: "tag", entityId: tagId, before: { label: before.label }, after: { label: name } });
    if (iconChanged) await writeAudit(tx, { actor: staffAudit(staff.id), action: "tag.icon", entityType: "tag", entityId: tagId, before: { icon: before.icon }, after: { icon: nextIcon } });
    return true;
  });
  if (!found) return failed("That tag no longer exists.", formData);
  await refresh();
  return { ok: true, message: "Saved." };
}

const moveSchema = z.object({ id, direction: z.enum(["up", "down"]) });

/** Swaps a tag with its neighbour in its own group (the order is renumbered 0..n on the way). */
export async function moveTag(tagId: string, direction: "up" | "down"): Promise<ActionState> {
  const staff = await requireCan("category.manage");
  const parsed = moveSchema.safeParse({ id: tagId, direction });
  if (!parsed.success) return { error: "Reload the page and try again." };
  const moved = await db.transaction(async (tx) => {
    const [tag] = await tx.select({ groupId: tags.groupId }).from(tags).where(eq(tags.id, tagId));
    if (!tag) return false;
    // Lock the group's tags so two moves can't interleave.
    const siblings = await tx.select({ id: tags.id, sortOrder: tags.sortOrder }).from(tags).where(eq(tags.groupId, tag.groupId)).orderBy(asc(tags.sortOrder), asc(tags.label)).for("update");
    const at = siblings.findIndex((s) => s.id === tagId);
    const to = direction === "up" ? at - 1 : at + 1;
    if (to < 0 || to >= siblings.length) return true;
    const order = siblings.map((s) => s.id);
    [order[at], order[to]] = [order[to], order[at]];
    for (const [i, sid] of order.entries()) {
      if (siblings.find((s) => s.id === sid)!.sortOrder !== i) await tx.update(tags).set({ sortOrder: i }).where(eq(tags.id, sid));
    }
    await writeAudit(tx, { actor: staffAudit(staff.id), action: "tag.move", entityType: "tag", entityId: tagId, before: { position: at }, after: { position: to } });
    return true;
  });
  if (!moved) return { error: "That tag no longer exists." };
  await refresh();
  return { ok: true };
}

const activeSchema = z.object({ id, active: z.boolean() });

/** Hides a tag from the editor and visitors (places keep it), or shows it again. */
export async function setTagActive(tagId: string, active: boolean): Promise<ActionState> {
  const staff = await requireCan("category.manage");
  const parsed = activeSchema.safeParse({ id: tagId, active });
  if (!parsed.success) return { error: "Reload the page and try again." };
  const found = await db.transaction(async (tx) => {
    const [before] = await tx.select({ active: tags.active }).from(tags).where(eq(tags.id, tagId)).for("update");
    if (!before) return false;
    if (before.active === active) return true;
    await tx.update(tags).set({ active }).where(eq(tags.id, tagId));
    await writeAudit(tx, {
      actor: staffAudit(staff.id), action: active ? "tag.activate" : "tag.deactivate", entityType: "tag", entityId: tagId,
      before: { active: before.active }, after: { active },
    });
    return true;
  });
  if (!found) return { error: "That tag no longer exists." };
  await refresh();
  return { ok: true };
}
