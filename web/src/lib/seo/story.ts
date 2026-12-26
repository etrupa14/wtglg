/**
 * The story-style landing page ("Date ideas in Pasig"): a numbered list of places, each with its "why we like it" line
 * and a short facts row, and no photos at all. Places without a line can't be in the list (and don't count toward
 * indexability); they go to a small "Also around here" line under it. Pure, so the page and tests share it.
 */
import type { Topic } from "../topics";
import type { Place, PlaceLabel } from "../types";
import { whyWeLikeIt } from "./note";

export type StoryFacts = {
  /** Up to MAX_CHIPS tags: the topic's own tags first (pour-over on a coffee page), then the place's others in order. */
  chips: PlaceLabel[];
  /** The pick-one tag (Price), when set. */
  price: PlaceLabel | null;
  hours: string | null;
};

export type StoryEntry = { place: Place; why: string; facts: StoryFacts };

export const MAX_CHIPS = 3;

export function storyFacts(place: Place, topic: Pick<Topic, "rule">): StoryFacts {
  const topicTags = new Set(topic.rule.anyTags ?? []);
  const multi = place.labels.filter((l) => !l.single);
  const chips = [...multi.filter((l) => topicTags.has(l.slug)), ...multi.filter((l) => !topicTags.has(l.slug))].slice(0, MAX_CHIPS);
  return { chips, price: place.labels.find((l) => l.single) ?? null, hours: place.hours?.trim() || null };
}

/** No photo ever reaches these pages: not in the markup, not in structured data, not in the share card. */
const withoutPhotos = (p: Place): Place => ({ ...p, photos: [] });

/** Splits a landing page's places (already in page order) into the numbered list and the ones with nothing to say yet. */
export function buildStory(places: Place[], topic: Pick<Topic, "rule">): { entries: StoryEntry[]; others: Place[] } {
  const entries: StoryEntry[] = [];
  const others: Place[] = [];
  for (const raw of places) {
    const place = withoutPhotos(raw);
    const why = whyWeLikeIt(place);
    if (why) entries.push({ place, why, facts: storyFacts(place, topic) });
    else others.push(place);
  }
  return { entries, others };
}
