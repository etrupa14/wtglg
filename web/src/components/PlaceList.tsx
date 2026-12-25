"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { Category, Place } from "@/lib/types";

/** Text filters, then big photo cards. The filter lives in ?category= so it can be linked. */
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
  const selected = useSearchParams().get("category") ?? "all";
  const present = categories.filter((c) => places.some((p) => p.category === c.slug));
  const shown =
    selected === "all" ? places : selected === "gems" ? places.filter((p) => p.tags.includes("gem")) : places.filter((p) => p.category === selected);

  const filter = (key: string, label: string) => (
    <Link
      key={key}
      href={key === "all" ? pathname : `${pathname}?category=${key}`}
      className="filter"
      aria-current={selected === key ? "true" : undefined}
      scroll={false}
      replace
    >
      {label}
    </Link>
  );

  return (
    <>
      <nav className="filters" aria-label="Filter places">
        {filter("all", "All")}
        {present.map((c) => filter(c.slug, c.plural))}
        {places.some((p) => p.tags.includes("gem")) && filter("gems", "Hidden gems")}
      </nav>


      {shown.length ? (
        <ul className="feed" aria-live="polite">
          {shown.map((p) => children[p.id])}
        </ul>
      ) : (
        <p className="results-sub" style={{ padding: "var(--space-8) 0" }}>{places.length ? "Nothing approved in this category yet." : "No places here yet. Check back soon."}</p>
      )}
    </>
  );
}
