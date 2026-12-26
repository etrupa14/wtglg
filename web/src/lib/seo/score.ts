/**
 * A place's SEO score, 0-100: how complete and trustworthy its page is for search. Pure, so the job, the admin and
 * tests share it. Each factor has a fixed weight; `missing` lists a tip for every factor not at full marks, the
 * "why we like it" note and the description first, then the biggest gain, in the voice staff see in the admin.
 * Photo factors count only photos we may use for search (src/lib/seo/photo-rights.ts).
 */
import type { SeoScoreItem } from "@/db/schema";

export type ScorePhoto = { permitted: boolean; caption: string };

export type ScoreInput = {
  description: string;
  tip: string | null;
  /** Approved photos, main photo first. */
  photos: ScorePhoto[];
  address: string;
  lat: number;
  lng: number;
  hours: string | null;
  hasNeighbourhood: boolean;
  hasCategory: boolean;
  tagCount: number;
  ownerVerified: boolean;
  authorVerified: boolean;
};

/** Bump when weights or rules change: it is part of the job's input hash, so every place is rescored once. */
export const SCORE_VERSION = 2;

export const DESCRIPTION_GOOD = 160;
export const DESCRIPTION_OK = 60;
export const MORE_PHOTOS = 3;
export const GOOD_TAGS = 3;

/**
 * `priority` orders the admin tips: the "why we like it" note and the description come first, because the story-style
 * landing pages print them and only places with one count toward a page going live. The rest follow by points gained.
 */
type Factor = { key: string; label: string; max: number; points: (i: ScoreInput) => number; tip: string; priority?: number };

const permitted = (i: ScoreInput) => i.photos.filter((p) => p.permitted);
const sentences = (text: string) => text.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length >= 12).length;

/** Description quality: long enough to say something, and more than one real sentence. */
export function descriptionPoints(description: string): number {
  const text = description.trim();
  if (text.length >= DESCRIPTION_GOOD) return sentences(text) >= 2 ? 15 : 11;
  if (text.length >= DESCRIPTION_OK) return 6;
  return 0;
}

export const SCORE_FACTORS: Factor[] = [
  {
    key: "tip",
    label: "Why we like it",
    max: 15,
    points: (i) => (i.tip?.trim() ? 15 : 0),
    tip: "Add a \u2018why we like it\u2019 note \u2014 this is what ranks. One line: what to get, when to go.",
    priority: 1,
  },
  {
    key: "description",
    label: "Description",
    max: 15,
    points: (i) => descriptionPoints(i.description),
    tip: `Write the description in your own words: 2\u20133 sentences, ${DESCRIPTION_GOOD}+ characters. Its first line shows on topic pages.`,
    priority: 2,
  },
  {
    key: "cover",
    label: "Cover photo we may use",
    max: 10,
    points: (i) => (i.photos[0]?.permitted ? 10 : 0),
    tip: "Make a photo we have rights to the main photo (one we took, one the owner sent, or ask the business).",
  },
  {
    key: "cover_alt",
    label: "Cover photo alt text",
    max: 3,
    points: (i) => (i.photos[0]?.permitted && i.photos[0].caption.trim() ? 3 : 0),
    tip: "Give the main photo a caption: it becomes the alt text.",
  },
  {
    key: "photos",
    label: `${MORE_PHOTOS}+ photos we may use`,
    max: 4,
    points: (i) => (permitted(i).length >= MORE_PHOTOS ? 4 : 0),
    tip: `Add photos we have rights to (${MORE_PHOTOS} or more).`,
  },
  { key: "address", label: "Address", max: 8, points: (i) => (i.address.trim() ? 8 : 0), tip: "Add the street address." },
  { key: "pin", label: "Map pin", max: 5, points: (i) => (i.lat !== 0 || i.lng !== 0 ? 5 : 0), tip: "Drop the map pin." },
  { key: "hours", label: "Hours", max: 8, points: (i) => (i.hours?.trim() ? 8 : 0), tip: "Add opening hours." },
  { key: "neighbourhood", label: "Neighbourhood", max: 8, points: (i) => (i.hasNeighbourhood ? 8 : 0), tip: "Pick the neighbourhood locals would name." },
  { key: "category", label: "Category", max: 3, points: (i) => (i.hasCategory ? 3 : 0), tip: "Pick a category." },
  {
    key: "tags",
    label: "Tags",
    max: 8,
    points: (i) => (i.tagCount >= GOOD_TAGS ? 8 : i.tagCount > 0 ? 4 : 0),
    tip: `Add at least ${GOOD_TAGS} tags (who it's for, the vibe, the craft).`,
  },
  { key: "owner_verified", label: "Owner verified", max: 7, points: (i) => (i.ownerVerified ? 7 : 0), tip: "Ask the business to check the page (Owner verified)." },
  { key: "author_verified", label: "Author verified", max: 6, points: (i) => (i.authorVerified ? 6 : 0), tip: "Visit and check the details (Author verified)." },
];

const priorityOf = new Map(SCORE_FACTORS.map((f) => [f.key, f.priority ?? Number.POSITIVE_INFINITY]));

export function scorePlace(input: ScoreInput): { score: number; breakdown: SeoScoreItem[]; missing: string[] } {
  const breakdown = SCORE_FACTORS.map((f) => {
    const points = Math.max(0, Math.min(f.max, f.points(input)));
    return { key: f.key, label: f.label, points, max: f.max, ...(points < f.max ? { tip: f.tip } : {}) };
  });
  const score = breakdown.reduce((sum, b) => sum + b.points, 0);
  // The note and the description first (they're what ranks), then the biggest gain.
  const missing = [...breakdown]
    .filter((b) => b.points < b.max)
    .sort((a, b) => priorityOf.get(a.key)! - priorityOf.get(b.key)! || b.max - b.points - (a.max - a.points))
    .map((b) => b.tip!);
  return { score, breakdown, missing };
}

/** Admin chip tone. */
export function scoreTone(score: number): "good" | "ok" | "low" {
  return score >= 80 ? "good" : score >= 50 ? "ok" : "low";
}
