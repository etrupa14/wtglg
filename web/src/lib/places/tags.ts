import "server-only";
import { asc, eq } from "drizzle-orm";
import { placeTags, tagGroups, tags } from "@/db/schema";
import type { Executor, Tx } from "./db";
import { PlaceValidationError } from "./errors";
import { groupAppliesTo, groupForCategory, tagGroupIds } from "./tag-rules";

/** A tag problem on a place: shown under the Tags field. */
export class TagValidationError extends PlaceValidationError {}

export type TagGroupRow = typeof tagGroups.$inferSelect;
export type TagRow = typeof tags.$inferSelect;

/** One tag as listed under a group: `home` is false where it only shows there (alsoIn). */
export type GroupTag = { id: string; slug: string; label: string; icon: string | null; active: boolean; home: boolean };
export type TagGroupWithTags = { id: string; slug: string; label: string; single: boolean; categoryIds: string[]; sortOrder: number; tags: GroupTag[] };

/** The whole vocabulary (a few dozen rows): groups in order, tags in order. */
export async function loadVocabulary(executor: Executor): Promise<{ groups: TagGroupRow[]; tags: TagRow[] }> {
  const [groupRows, tagRows] = await Promise.all([
    executor.select().from(tagGroups).orderBy(asc(tagGroups.sortOrder), asc(tagGroups.label)),
    executor.select().from(tags).orderBy(asc(tags.sortOrder), asc(tags.label)),
  ]);
  return { groups: groupRows, tags: tagRows };
}

/** Every group with its tags (including the ones shown there through alsoIn), in display order. */
export async function listTagGroups(executor: Executor, { activeOnly = false } = {}): Promise<TagGroupWithTags[]> {
  const vocab = await loadVocabulary(executor);
  return vocab.groups.map((g) => ({
    id: g.id,
    slug: g.slug,
    label: g.label,
    single: g.single,
    categoryIds: g.categoryIds,
    sortOrder: g.sortOrder,
    tags: vocab.tags
      .filter((t) => tagGroupIds(t).includes(g.id) && (!activeOnly || t.active))
      .map((t) => ({ id: t.id, slug: t.slug, label: t.label, icon: t.icon, active: t.active, home: t.groupId === g.id })),
  }));
}

/** The place's tag slugs, in display order (group, then tag). */
export async function placeTagSlugs(executor: Executor, placeId: string): Promise<string[]> {
  const rows = await executor
    .select({ slug: tags.slug })
    .from(placeTags)
    .innerJoin(tags, eq(tags.id, placeTags.tagId))
    .innerJoin(tagGroups, eq(tagGroups.id, tags.groupId))
    .where(eq(placeTags.placeId, placeId))
    .orderBy(asc(tagGroups.sortOrder), asc(tags.sortOrder), asc(tags.label));
  return rows.map((r) => r.slug);
}

const list = (words: string[]) => words.join(", ");
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/**
 * Works out a place's tags after a save, and validates the request.
 *
 * - `wanted` undefined: the place keeps its tags, minus those that don't apply to `categoryId` (a category change
 *   drops them).
 * - `wanted` given: it replaces the place's tags. Each must exist, be active (an inactive tag the place already has may
 *   stay), apply to the category, and a pick-one group may have at most one. Inactive tags the place has that still
 *   apply are kept even when not sent: the editor doesn't show them, so it can't mean to remove them.
 *
 * Throws TagValidationError (nothing is saved). Returns the tag rows to store.
 */
export async function resolvePlaceTags(
  tx: Tx,
  { wanted, categoryId, current }: { wanted: string[] | undefined; categoryId: string; current: string[] },
): Promise<{ id: string; slug: string }[]> {
  if (wanted === undefined && current.length === 0) return [];
  const vocab = await loadVocabulary(tx);
  const bySlug = new Map(vocab.tags.map((t) => [t.slug, t]));
  const groups = new Map(vocab.groups.map((g) => [g.id, g]));
  const applies = (t: TagRow) => Boolean(groupForCategory(t, groups, categoryId));

  if (wanted === undefined) {
    return current.map((s) => bySlug.get(s)).filter((t): t is TagRow => Boolean(t && applies(t)));
  }

  const slugs = [...new Set(wanted)];
  const unknown = slugs.filter((s) => !bySlug.has(s));
  if (unknown.length) throw new TagValidationError(`Unknown ${plural(unknown.length, "tag", "tags")}: ${list(unknown)}`);
  const picked = slugs.map((s) => bySlug.get(s)!);

  const retired = picked.filter((t) => !t.active && !current.includes(t.slug));
  if (retired.length) throw new TagValidationError(`No longer in use: ${list(retired.map((t) => t.label))}. Pick from the list.`);

  const outside = picked.filter((t) => !applies(t));
  if (outside.length) throw new TagValidationError(`${list(outside.map((t) => t.label))} ${plural(outside.length, "doesn't", "don't")} apply to this category.`);

  // Inactive tags the place has, still in scope, that the editor couldn't show.
  const kept = current
    .map((s) => bySlug.get(s))
    .filter((t): t is TagRow => Boolean(t && !t.active && applies(t) && !slugs.includes(t.slug)));
  const result = [...picked, ...kept];

  for (const g of vocab.groups.filter((g) => g.single && groupAppliesTo(g, categoryId))) {
    const inGroup = result.filter((t) => groupForCategory(t, groups, categoryId)?.id === g.id);
    if (inGroup.length > 1) throw new TagValidationError(`Pick one ${g.label.toLowerCase()}: ${list(inGroup.map((t) => t.label))}.`);
  }
  return result.map((t) => ({ id: t.id, slug: t.slug }));
}

/**
 * Tags a merged duplicate passes to the survivor: those that apply to the survivor's category, skipping pick-one
 * groups the survivor (or an earlier tag) already fills.
 */
export async function mergeableTags(tx: Tx, { source, target, categoryId }: { source: string[]; target: string[]; categoryId: string }) {
  const vocab = await loadVocabulary(tx);
  const bySlug = new Map(vocab.tags.map((t) => [t.slug, t]));
  const groups = new Map(vocab.groups.map((g) => [g.id, g]));
  const filled = new Set(
    target
      .map((s) => bySlug.get(s))
      .map((t) => (t ? groupForCategory(t, groups, categoryId) : undefined))
      .filter((g) => g?.single)
      .map((g) => g!.id),
  );
  const out: string[] = [];
  for (const slug of source) {
    const t = bySlug.get(slug);
    if (!t || target.includes(slug)) continue;
    const g = groupForCategory(t, groups, categoryId);
    if (!g) continue;
    if (g.single) {
      if (filled.has(g.id)) continue;
      filled.add(g.id);
    }
    out.push(t.id);
  }
  return out;
}

/** Replaces the place's tags with `tagIds`. */
export async function setPlaceTags(tx: Tx, placeId: string, tagIds: string[]): Promise<void> {
  await tx.delete(placeTags).where(eq(placeTags.placeId, placeId));
  if (tagIds.length) await tx.insert(placeTags).values(tagIds.map((tagId) => ({ placeId, tagId })));
}

/** Sorted, de-duplicated slugs: the form audit entries record them in. */
export const sortedSlugs = (slugs: string[]) => [...new Set(slugs)].sort();
