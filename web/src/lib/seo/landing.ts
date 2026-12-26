import "server-only";
import { getDestination, getNeighbourhood, listPlaces, type DestinationSummary, type PublicNeighbourhood } from "../data";
import { TOPICS, getTopic, isIndexable, matchesTopic, topicDescription, topicIntro, type Topic, type TopicCopyContext } from "../topics";
import type { Place } from "../types";
import { placeArea, topicSubject } from "../where";
import { neighbourhoodPath, topicPath } from "./pages";
import { buildStory, type StoryEntry } from "./story";

/**
 * A landing page, computed live from the city's cached places with the same rules the job stores
 * (src/lib/seo/pages.ts): `/<city>/<topic>`, `/<city>/<neighbourhood>` and `/<city>/<neighbourhood>/<topic>`.
 */
export type Landing = {
  path: string;
  city: DestinationSummary;
  neighbourhood: PublicNeighbourhood | null;
  topic: Topic;
  /** "Pasig" or "Buting, Pasig". */
  where: string;
  title: string;
  heading: string;
  intro: string;
  description: string;
  /**
   * The numbered list: qualifying places with a "why we like it" line (tip, else the description's first sentence),
   * staff and owner picks first, then the freshest. No photos (these pages are text-first).
   */
  entries: StoryEntry[];
  /** Qualifying places with nothing to say yet: a small "Also around here" line, never counted for indexing. */
  others: Place[];
  /** Indexable from 3 entries (places with a note); fewer: noindex, follow. */
  indexable: boolean;
  related: { label: string; href: string; count: number }[];
  breadcrumbs: { name: string; path: string }[];
};

const WHERE_TO_GO = "where-to-go";

/** Never by popularity: staff picks and owner-checked pages first, then what changed most recently. */
function pickScore(p: Place): number {
  return (p.tags.includes("gem") || p.tags.includes("community") ? 2 : 0) + (p.tags.includes("verified") ? 1 : 0) + (p.ownerVerifiedAt ? 1 : 0);
}
export function sortForLanding(places: Place[]): Place[] {
  return [...places].sort((a, b) => pickScore(b) - pickScore(a) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") || a.name.localeCompare(b.name));
}

function mostCommon(values: string[], limit: number): string[] {
  const counts = new Map<string, number>();
  values.forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([v]) => v);
}

export function copyContext(places: Place[], city: string, neighbourhood?: string): TopicCopyContext {
  const hours = places.filter((p) => p.hours?.trim()).length;
  return {
    where: neighbourhood ? `${neighbourhood}, ${city}` : city,
    city,
    neighbourhood,
    count: places.length,
    names: places.map((p) => p.name),
    neighbourhoods: neighbourhood ? [] : mostCommon(places.map((p) => placeArea(p)).filter(Boolean), 3),
    // Shared tags, minus price (single-pick groups): "pour-over / filter", "date night".
    tags: mostCommon(places.flatMap((p) => p.labels.filter((l) => !l.single).map((l) => l.label.toLowerCase())), 3),
    withHours: hours,
    prices: mostCommon(places.flatMap((p) => p.labels.filter((l) => l.single).map((l) => l.label)), 2),
  };
}

export async function getLanding(citySlug: string, topicSlug: string | null, neighbourhoodSlug: string | null): Promise<Landing | null> {
  const topic = getTopic(topicSlug ?? WHERE_TO_GO);
  if (!topic) return null;
  const [city, neighbourhood, all] = await Promise.all([
    getDestination(citySlug),
    neighbourhoodSlug ? getNeighbourhood(citySlug, neighbourhoodSlug) : Promise.resolve(null),
    listPlaces(citySlug),
  ]);
  if (!city || (neighbourhoodSlug && !neighbourhood)) return null;

  const inScope = neighbourhood ? all.filter((p) => p.neighbourhood?.slug === neighbourhood.slug) : all;
  const places = sortForLanding(inScope.filter((p) => matchesTopic(topic, topicSubject(p))));
  if (!places.length) return null;

  const where = neighbourhood ? `${neighbourhood.name}, ${city.name}` : city.name;
  const { entries, others } = buildStory(places, topic);
  // The intro names the places in the list (the ones we have something to say about); with none yet, all of them.
  const ctx = copyContext(entries.length ? entries.map((e) => e.place) : places, city.name, neighbourhood?.name);
  const path = neighbourhood ? neighbourhoodPath(city.slug, neighbourhood.slug, topic.slug) : topicPath(city.slug, topic.slug);

  // Internal links: the same topic in each neighbourhood (city pages), other topics here.
  const related: Landing["related"] = [];
  if (!neighbourhood) {
    const hoods = new Map<string, { name: string; count: number }>();
    for (const p of places) if (p.neighbourhood) hoods.set(p.neighbourhood.slug, { name: p.neighbourhood.name, count: (hoods.get(p.neighbourhood.slug)?.count ?? 0) + 1 });
    for (const [slug, h] of [...hoods.entries()].sort((a, b) => b[1].count - a[1].count || a[1].name.localeCompare(b[1].name))) {
      related.push({ label: topic.slug === WHERE_TO_GO ? h.name : `${topic.label} in ${h.name}`, href: neighbourhoodPath(city.slug, slug, topic.slug), count: h.count });
    }
  }
  for (const other of TOPICS) {
    if (other.slug === topic.slug) continue;
    const count = inScope.filter((p) => matchesTopic(other, topicSubject(p))).length;
    if (!count) continue;
    const href = neighbourhood ? neighbourhoodPath(city.slug, neighbourhood.slug, other.slug) : other.slug === WHERE_TO_GO ? `/${city.slug}` : topicPath(city.slug, other.slug);
    related.push({ label: other.label, href, count });
  }

  const breadcrumbs = [
    { name: city.name, path: `/${city.slug}` },
    ...(neighbourhood ? [{ name: neighbourhood.name, path: neighbourhoodPath(city.slug, neighbourhood.slug) }] : []),
    ...(topic.slug !== WHERE_TO_GO || !neighbourhood ? [{ name: topic.label, path }] : []),
  ];

  return {
    path,
    city,
    neighbourhood,
    topic,
    where,
    title: topic.title(where),
    heading: topic.heading(where),
    intro: topicIntro(topic, ctx),
    description: topicDescription(topic, ctx),
    entries,
    others,
    indexable: isIndexable(entries.length),
    related,
    breadcrumbs,
  };
}
