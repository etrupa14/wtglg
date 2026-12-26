/**
 * Which landing pages a city has, and which places each lists. Pure: the job feeds it a city's approved places and
 * stores the result; the pages themselves apply the same rules live (src/lib/topics.ts).
 *
 * - `/<city>/<topic>` for every topic with at least one place (not "where-to-go": that's the city page, /<city>);
 * - `/<city>/<neighbourhood>` ("where to go in Buting") for every neighbourhood with at least one place;
 * - `/<city>/<neighbourhood>/<topic>` for every other topic with at least one place there.
 * Chains never count (matchesTopic). Every qualifying place is a member (the page exists and lists it), but a page is
 * indexable only from MIN_INDEXABLE_PLACES places that have a "why we like it" line (a tip or a description, see
 * ./note.ts): a list of names with nothing to say isn't worth a search result. A detail topic ("Quiet places") that
 * lists the same places as another page there isn't indexable either (indexableTopics).
 */
import { TOPICS, indexableTopics, matchesTopic } from "../topics";

export type PagePlace = {
  id: string;
  category: string;
  tagSlugs: string[];
  neighbourhood: { id: string; slug: string } | null;
  updatedAt: Date;
  /** It has a "why we like it" line (tip or description). Only these count toward indexability. */
  hasNote: boolean;
};

export type ComputedPage = {
  path: string;
  kind: "topic" | "neighbourhood" | "neighbourhood_topic";
  neighbourhoodId: string | null;
  topic: string | null;
  placeIds: string[];
  placeCount: number;
  indexable: boolean;
  lastmod: Date;
};

const WHERE_TO_GO = "where-to-go";

export const topicPath = (city: string, topic: string) => `/${city}/${topic}`;
export const neighbourhoodPath = (city: string, hood: string, topic?: string | null) => (topic && topic !== WHERE_TO_GO ? `/${city}/${hood}/${topic}` : `/${city}/${hood}`);

function page(path: string, kind: ComputedPage["kind"], neighbourhoodId: string | null, topic: string | null, members: PagePlace[], indexable: boolean): ComputedPage {
  const placeIds = members.map((m) => m.id).sort();
  const lastmod = new Date(Math.max(...members.map((m) => m.updatedAt.getTime())));
  return { path, kind, neighbourhoodId, topic, placeIds, placeCount: placeIds.length, indexable, lastmod };
}

export function computeCityPages(citySlug: string, places: PagePlace[]): ComputedPage[] {
  const out: ComputedPage[] = [];
  const subject = (p: PagePlace) => ({ category: p.category, tagSlugs: p.tagSlugs });
  const live = (scope: PagePlace[]) => indexableTopics(scope.map((p) => ({ id: p.id, subject: subject(p), noted: p.hasNote })));
  const inCity = live(places);
  for (const topic of TOPICS) {
    if (topic.slug === WHERE_TO_GO) continue; // /<city>/where-to-go redirects to /<city>
    const members = places.filter((p) => matchesTopic(topic, subject(p)));
    if (members.length) out.push(page(topicPath(citySlug, topic.slug), "topic", null, topic.slug, members, inCity.has(topic.slug)));
  }
  const hoods = new Map<string, { id: string; slug: string }>();
  for (const p of places) if (p.neighbourhood) hoods.set(p.neighbourhood.id, p.neighbourhood);
  for (const hood of hoods.values()) {
    const inHood = places.filter((p) => p.neighbourhood?.id === hood.id);
    const inThisHood = live(inHood);
    for (const topic of TOPICS) {
      const members = inHood.filter((p) => matchesTopic(topic, subject(p)));
      if (!members.length) continue;
      const isAll = topic.slug === WHERE_TO_GO;
      out.push(page(neighbourhoodPath(citySlug, hood.slug, topic.slug), isAll ? "neighbourhood" : "neighbourhood_topic", hood.id, isAll ? null : topic.slug, members, inThisHood.has(topic.slug)));
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
