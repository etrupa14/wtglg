"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { Category, Place, PlaceLabel } from "@/lib/types";
import { PoseWtg } from "./brand/Poses";
import { TagIcon } from "./TagIcon";

/** Old links used `?category=tag-parking` for a tag; they still work. */
const TAG_PREFIX = "tag-";
/** Every-category groups worth filtering by. Practical facts and price stay on the place page. */
const FILTER_GROUPS = new Set(["good-for", "vibe"]);
/** At most this many tag chips, the most used first (kept in display order). */
const MAX_TAG_FILTERS = 10;

/**
 * Text filters, then big photo cards. `?category=` (a category, "verified" or "gems") and `?tag=` combine, so they can be linked.
 * Tag chips: Good for and Vibe, plus the category's own group (Coffee & craft, ...) once a category is picked; only
 * tags used by a place in view.
 */
export function PlaceList({
  places,
  categories,
  children,
}: {
  places: Place[];
  categories: Category[];
  /** One rendered <PlaceCard> per place, keyed by place id, so cards stay server components. */
  children: Record<string, React.ReactNode>;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const rawCategory = params.get("category") ?? "all";
  const legacyTag = rawCategory.startsWith(TAG_PREFIX) ? rawCategory.slice(TAG_PREFIX.length) : null;
  const selected = legacyTag ? "all" : rawCategory;
  const tagSlug = params.get("tag") ?? legacyTag;

  const present = categories.filter((c) => places.some((p) => p.category === c.slug));
  const inCategory =
    selected === "all"
      ? places
      : selected === "verified"
        ? places.filter((p) => p.tags.includes("verified"))
        : selected === "gems"
          ? places.filter((p) => p.tags.includes("gem"))
          : places.filter((p) => p.category === selected);
  const isCategory = selected !== "all" && selected !== "gems" && selected !== "verified";
  const shown = tagSlug ? inCategory.filter((p) => p.labels.some((l) => l.slug === tagSlug)) : inCategory;

  const tagFilters = usefulTags(inCategory, isCategory, tagSlug);

  const href = (category: string, tag: string | null) => {
    const q = new URLSearchParams();
    if (category !== "all") q.set("category", category);
    if (tag) q.set("tag", tag);
    const s = q.toString();
    return s ? `${pathname}?${s}` : pathname;
  };
  // Picking a category keeps the tag only if it still makes sense there (an every-category tag).
  const keepTag = tagSlug && places.some((p) => p.labels.some((l) => l.slug === tagSlug && !l.scoped)) ? tagSlug : null;

  const filter = (key: string, label: string) => (
    <Link key={key} href={href(key, keepTag)} className="filter" aria-current={selected === key ? "true" : undefined} scroll={false} replace>
      {label}
    </Link>
  );

  return (
    <>
      <div className="filter-bar">
        <nav className="filters" aria-label="Filter places">
          {filter("all", "All")}
          {present.map((c) => filter(c.slug, c.plural))}
          {places.some((p) => p.tags.includes("verified")) && filter("verified", "Author verified")}
          {places.some((p) => p.tags.includes("gem")) && filter("gems", "Hidden gems")}
        </nav>
        {tagFilters.length > 0 && (
          <nav className="filters filters-tags" aria-label="Filter by tag">
            {tagFilters.map((l) => {
              const on = l.slug === tagSlug;
              return (
                <Link key={l.slug} href={href(selected, on ? null : l.slug)} className="filter filter-tag" aria-current={on ? "true" : undefined} scroll={false} replace>
                  <TagIcon icon={l.icon} />
                  {l.label}
                </Link>
              );
            })}
          </nav>
        )}
      </div>

      {shown.length ? (
        <ul className="feed" aria-live="polite">
          {shown.map((p) => children[p.id])}
        </ul>
      ) : (
        <div className="empty">
          <PoseWtg height={110} />
          {places.length ? (
            <p className="body-sm">Nothing here for that yet. Try another filter.</p>
          ) : (
            <p className="body-sm">
              Nothing around here yet. Know a spot? <Link href="/suggest">Suggest it.</Link>
            </p>
          )}
        </div>
      )}
    </>
  );
}

/** The tag chips worth showing for these places (see FILTER_GROUPS), most used first, then in display order. */
function usefulTags(places: Place[], categoryPicked: boolean, current: string | null): PlaceLabel[] {
  const counts = new Map<string, { label: PlaceLabel; count: number; order: number }>();
  let order = 0;
  for (const p of places) {
    for (const l of p.labels) {
      if (!(FILTER_GROUPS.has(l.groupSlug) || (categoryPicked && l.scoped))) continue;
      const hit = counts.get(l.slug);
      if (hit) hit.count++;
      else counts.set(l.slug, { label: l, count: 1, order: order++ });
    }
  }
  // The tag in the URL always has a chip, so it can be cleared.
  if (current && !counts.has(current)) {
    const label = places.flatMap((p) => p.labels).find((l) => l.slug === current);
    if (label) counts.set(current, { label, count: 0, order: order++ });
  }
  const all = [...counts.values()];
  const top = new Set(
    [...all]
      .sort((a, b) => b.count - a.count || a.order - b.order)
      .slice(0, MAX_TAG_FILTERS)
      .map((x) => x.label.slug),
  );
  if (current) top.add(current);
  return all.filter((x) => top.has(x.label.slug)).sort((a, b) => a.order - b.order).map((x) => x.label);
}
