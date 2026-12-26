"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { startPageTransition } from "@/components/PageTransition";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LocateFixed, Search } from "lucide-react";
import type { DestinationSummary, NeighbourhoodOption } from "@/lib/data";
import { PoseWtg } from "@/components/brand/Poses";
import { TopicIcon } from "@/components/TopicIcon";
import { INTENTS, getIntent } from "@/lib/topics";

const normalise = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

/** One row in the combobox: a city ("Pasig") or a neighbourhood ("Buting · Pasig"). `path` is "pasig" or "pasig/buting". */
type Option = { path: string; name: string; meta: string; count: number };

type WhereToProps = { destinations: DestinationSummary[]; popular: DestinationSummary[]; neighbourhoods?: NeighbourhoodOption[] };

const noopSubscribe = () => () => {};
/** `?intent=` from the address bar, read in the browser so the home page itself stays static (and typing is never remounted). */
function useUrlIntent() {
  const search = useSyncExternalStore(noopSubscribe, () => window.location.search, () => "");
  return getIntent(new URLSearchParams(search).get("intent"))?.key;
}

/**
 * The home screen, in the order people decide: the intent buttons (Eat · Coffee · Date · Gig · Play · Shop), then
 * "Around where?" (a city or neighbourhood combobox), then quick picks and "Near me". An intent opens the results near
 * you, or near the city or neighbourhood typed in the box; results cross city lines.
 *
 * `?intent=` comes from the results page's "change" link (`/?intent=coffee`): the intent stays picked, the box takes
 * focus, and choosing an area goes to that intent's results there instead of the city page.
 */
export function WhereTo({ destinations, popular, neighbourhoods = [] }: WhereToProps) {
  const intent = useUrlIntent();
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [noMatch, setNoMatch] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (intent) input.current?.focus();
  }, [intent]);

  const matches = useMemo((): Option[] => {
    const q = normalise(query);
    if (!q) return [];
    // Names that start with the query first, then names containing it, then province (or city) matches.
    const score = (name: string, also: string[]) => {
      const n = normalise(name);
      if (n.startsWith(q) || n.split(/[\s()-]+/).some((w) => w.startsWith(q))) return 0;
      if (n.includes(q) || also.some((a) => normalise(a).startsWith(q))) return 1;
      return 3;
    };
    const cities = destinations.map((d) => ({
      o: { path: d.slug, name: d.name, meta: d.placeCount === 0 ? "No spots yet" : `${d.placeCount} ${d.placeCount === 1 ? "spot" : "spots"}`, count: d.placeCount },
      s: Math.min(score(d.name, []), normalise(d.province).includes(q) ? 2 : 3),
    }));
    const hoods = neighbourhoods.map((n) => ({
      o: { path: `${n.citySlug}/${n.slug}`, name: n.name, meta: n.cityName, count: n.placeCount },
      s: score(n.name, n.aliases),
    }));
    return [...cities, ...hoods]
      .filter((x) => x.s < 3)
      .sort((a, b) => a.s - b.s || b.o.count - a.o.count)
      .map((x) => x.o)
      .slice(0, 6);
  }, [destinations, neighbourhoods, query]);

  /** A picked area: its page, or that area's results when an intent came with us from the results page. */
  const push = (href: string) => { startPageTransition(href); router.push(href); };
  const go = (path: string) => push(intent ? `/near?${new URLSearchParams({ intent, from: path })}` : `/${path}`);
  /** An intent: near what's typed in the box if it matches a city or neighbourhood, else near you. */
  const goIntent = (key: string) => {
    const from = query.trim() ? matches[active]?.path : undefined;
    push(`/near?${new URLSearchParams({ intent: key, ...(from ? { from } : {}) })}`);
  };

  return (
    <div className="where">
      <section className="where-section" aria-labelledby={`${listId}-intents`}>
        <h2 className="zine-head" id={`${listId}-intents`}>What are you after?</h2>
        <ul className="intents" aria-labelledby={`${listId}-intents`}>
          {INTENTS.map((i) => (
            <li key={i.key}>
              <button type="button" className="intent sticker" aria-pressed={i.key === intent ? true : undefined} onClick={() => goIntent(i.key)}>
                <TopicIcon icon={i.icon} />
                {i.label}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div className="where-section">
      <label className="zine-head" htmlFor={`${listId}-input`}>Around where?</label>
      <div className="where-box">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (matches[active]) go(matches[active].path);
          else if (query.trim()) setNoMatch(true);
        }}
      >
        <div className="where-field sticker">
          <Search aria-hidden />
          <input
            id={`${listId}-input`}
            ref={input}
            className="where-input"
            placeholder="City or neighbourhood"
            role="combobox"
            aria-expanded={open && matches.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && matches[active] ? `${listId}-${matches[active].path.replace("/", "--")}` : undefined}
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
          {matches.map((o, i) => (
            <li
              key={o.path}
              id={`${listId}-${o.path.replace("/", "--")}`}
              role="option"
              aria-selected={i === active}
              className="where-option"
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(o.path)}
            >
              <span className="where-option-name">{o.name}</span>
              <span className="where-option-meta">{o.meta}</span>
            </li>
          ))}
        </ul>
      )}
      </div>

      <div role="status" style={{ marginTop: noMatch ? "var(--space-3)" : 0 }}>
        {noMatch && (
          <div className="brand-moment">
            <PoseWtg height={96} />
            <p className="hero-sub" style={{ margin: 0 }}>
              Nothing around here by that name. We don’t search addresses yet, so try a city or a neighbourhood, or use your location.
            </p>
          </div>
        )}
      </div>
      </div>

      <div className="quick">
        {popular.map((d) => (
          <Link key={d.slug} href={intent ? `/near?${new URLSearchParams({ intent, from: d.slug })}` : `/${d.slug}`}>{d.name}</Link>
        ))}
        <Link href={intent ? `/near?${new URLSearchParams({ intent })}` : "/near"} className="locate">
          <LocateFixed aria-hidden />
          Near me
        </Link>
      </div>
    </div>
  );
}
