/**
 * Tag rules shared by the service, the public data layer and the editor (safe to import from client components).
 * A group applies to every category when its `categoryIds` is empty, else only to those categories. A tag shows
 * under its own group and under any `alsoInGroupIds` (one "Chain" tag for Café and Food).
 */

export type GroupScope = { id: string; categoryIds: string[] };

/** Whether a group is shown for a place of `categoryId` (no category yet: only the every-category groups). */
export function groupAppliesTo(group: Pick<GroupScope, "categoryIds">, categoryId: string | null | undefined): boolean {
  return group.categoryIds.length === 0 || (!!categoryId && group.categoryIds.includes(categoryId));
}

/** The groups a tag shows under, own group first. */
export function tagGroupIds(tag: { groupId: string; alsoInGroupIds: string[] }): string[] {
  return [tag.groupId, ...tag.alsoInGroupIds.filter((id) => id !== tag.groupId)];
}

/** The first of the tag's groups that applies to the category, or undefined when the tag doesn't apply. */
export function groupForCategory<G extends GroupScope>(
  tag: { groupId: string; alsoInGroupIds: string[] },
  groups: Map<string, G>,
  categoryId: string | null | undefined,
): G | undefined {
  for (const id of tagGroupIds(tag)) {
    const group = groups.get(id);
    if (group && groupAppliesTo(group, categoryId)) return group;
  }
  return undefined;
}

/** "₱₱ · Mid-range" → "₱₱": the short form shown next to the category ("Café · ₱₱"). */
export function shortTagLabel(label: string): string {
  return label.split(" · ")[0].trim() || label;
}
