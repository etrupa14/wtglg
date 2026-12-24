"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LocateFixed, Search } from "lucide-react";
import type { DestinationSummary } from "@/lib/data";

const normalise = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/** The one question on the home screen: a destination combobox, a few quick picks, and "use my location". */
export function WhereTo({ destinations, popular }: { destinations: DestinationSummary[]; popular: DestinationSummary[] }) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [noMatch, setNoMatch] = useState(false);

  const matches = useMemo(() => {
    const q = normalise(query);
    if (!q) return [];
    // Names that start with the query first, then names containing it, then province matches.
    const score = (d: DestinationSummary) => {
      const name = normalise(d.name);
      if (name.startsWith(q) || name.split(/[\s()-]+/).some((w) => w.startsWith(q))) return 0;
      if (name.includes(q)) return 1;
      if (normalise(d.province).includes(q)) return 2;
      return 3;
    };
    return destinations
      .map((d) => ({ d, s: score(d) }))
      .filter((x) => x.s < 3)
      .sort((a, b) => a.s - b.s || b.d.placeCount - a.d.placeCount)
      .map((x) => x.d)
      .slice(0, 6);
  }, [destinations, query]);

  const go = (slug: string) => router.push(`/${slug}`);

  return (
    <div className="where">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (matches[active]) go(matches[active].slug);
          else if (query.trim()) setNoMatch(true);
        }}
      >
        <div className="where-field">
          <Search aria-hidden />
          <label htmlFor={`${listId}-input`} className="live">City or address</label>
          <input
            id={`${listId}-input`}
            className="where-input"
            placeholder="City or address"
            role="combobox"
            aria-expanded={open && matches.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && matches[active] ? `${listId}-${matches[active].slug}` : undefined}
            autoComplete="off"
            enterKeyHint="go"
            value={query}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 120)}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
              setOpen(true);
              setNoMatch(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, matches.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
              } else if (e.key === "Escape") setOpen(false);
            }}
          />
          <button className="where-go" aria-label="Go">
            <ArrowRight aria-hidden />
          </button>
        </div>
      </form>

      {open && matches.length > 0 && (
        <ul className="where-list" id={listId} role="listbox" aria-label="Destinations">
          {matches.map((d, i) => (
            <li
              key={d.slug}
              id={`${listId}-${d.slug}`}
              role="option"
              aria-selected={i === active}
              className="where-option"
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(d.slug)}
            >
              <span className="where-option-name">{d.name}</span>
              <span className="where-option-meta">{d.placeCount} places</span>
            </li>
          ))}
        </ul>
      )}

      <p role="status" className="hero-sub" style={{ margin: noMatch ? "var(--space-3) 0 0" : 0 }}>
        {noMatch ? "We don’t search addresses yet. Try a city, or use your location." : ""}
      </p>

      <div className="quick" style={{ marginTop: "var(--space-5)" }}>
        {popular.map((d) => (
          <Link key={d.slug} href={`/${d.slug}`}>{d.name}</Link>
        ))}
        <Link href="/near" className="locate">
          <LocateFixed aria-hidden />
          Near me
        </Link>
      </div>
    </div>
  );
}
