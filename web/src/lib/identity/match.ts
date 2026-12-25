/**
 * Scores how likely two place records are the same real-world place.
 *
 * An exact identifier hit (same Facebook page, phone, ...) is decisive. Otherwise three weak signals
 * are blended: how close the pins are, how alike the names are, how alike the addresses are.
 * The result is a hint for a human reviewer, never an automatic merge.
 */
import { distanceKm, type LatLng } from "../maps";
import type { Identifier } from "./identifiers";

/** Pins this close are almost certainly the same spot (a pin on a building vs. on its entrance). */
export const STRONG_DISTANCE_M = 150;
/** Beyond this, location says nothing: neighbouring venues are normal in a busy street. */
export const WEAK_DISTANCE_M = 500;
/** Distance score at WEAK_DISTANCE_M; falls linearly from 1 at STRONG_DISTANCE_M, then drops to 0 past it. */
export const WEAK_DISTANCE_SCORE = 0.3;

/** Blend weights (sum to 1). Name is the best single signal, pins are noisy, addresses are often missing or free-form. */
export const WEIGHT_NAME = 0.5;
export const WEIGHT_DISTANCE = 0.35;
export const WEIGHT_ADDRESS = 0.15;

/** Name similarity from which two names are "the same name" for the rules below. */
export const NAME_MATCH = 0.6;
/** Same name within STRONG_DISTANCE_M is floored at this score: it is a duplicate even if the address text differs. */
export const SAME_NAME_NEARBY_FLOOR = 0.85;

/** Score at which a reviewer should be warned "this looks like an existing place". */
export const LIKELY_DUPLICATE = 0.75;
/** Below this a candidate is not worth showing at all. */
export const MIN_REPORTED_SCORE = 0.35;

export type PlaceFingerprint = {
  /** Output of normalizeName. */
  nameNormalized: string;
  /** Output of normalizeAddress; empty or missing when unknown. */
  addressNormalized?: string;
  location: LatLng;
  identifiers?: Identifier[];
};

export type MatchResult = { score: number; reasons: string[] };

function trigrams(text: string): Set<string> {
  // Same recipe as pg_trgm: each word padded with two leading and one trailing space.
  const grams = new Set<string>();
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const padded = `  ${word} `;
    for (let i = 0; i + 3 <= padded.length; i++) grams.add(padded.slice(i, i + 3));
  }
  return grams;
}

/** Trigram similarity in 0..1 (shared / total distinct trigrams), the same measure as pg_trgm's similarity(). */
export function trigramSimilarity(a: string, b: string): number {
  const ga = trigrams(a);
  const gb = trigrams(b);
  if (!ga.size || !gb.size) return 0;
  let shared = 0;
  for (const g of ga) if (gb.has(g)) shared++;
  return shared / (ga.size + gb.size - shared);
}

export function distanceScore(meters: number): number {
  if (meters <= STRONG_DISTANCE_M) return 1;
  if (meters > WEAK_DISTANCE_M) return 0;
  const t = (meters - STRONG_DISTANCE_M) / (WEAK_DISTANCE_M - STRONG_DISTANCE_M);
  return 1 - t * (1 - WEAK_DISTANCE_SCORE);
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function scoreMatch(candidate: PlaceFingerprint, existing: PlaceFingerprint): MatchResult {
  const reasons: string[] = [];

  const shared = (candidate.identifiers ?? []).filter((c) =>
    (existing.identifiers ?? []).some((e) => e.kind === c.kind && e.valueNormalized === c.valueNormalized),
  );
  for (const id of shared) reasons.push(`Same ${id.kind.replace(/_/g, " ")}: ${id.valueNormalized}`);

  const meters = distanceKm(candidate.location, existing.location) * 1000;
  const near = distanceScore(meters);
  if (meters <= WEAK_DISTANCE_M) reasons.push(`${Math.round(meters)} m away`);

  const nameSim = trigramSimilarity(candidate.nameNormalized, existing.nameNormalized);
  if (nameSim >= 0.3) reasons.push(`Name similarity ${pct(nameSim)}`);

  const bothAddresses = Boolean(candidate.addressNormalized && existing.addressNormalized);
  const addressSim = bothAddresses ? trigramSimilarity(candidate.addressNormalized!, existing.addressNormalized!) : 0;
  if (bothAddresses && addressSim >= 0.5) reasons.push(`Address similarity ${pct(addressSim)}`);

  if (shared.length) return { score: 1, reasons }; // decisive

  // Missing addresses don't count against a match: spread their weight over the other signals.
  const weights = WEIGHT_NAME + WEIGHT_DISTANCE + (bothAddresses ? WEIGHT_ADDRESS : 0);
  let score = (WEIGHT_NAME * nameSim + WEIGHT_DISTANCE * near + (bothAddresses ? WEIGHT_ADDRESS * addressSim : 0)) / weights;
  if (nameSim >= NAME_MATCH && meters <= STRONG_DISTANCE_M) score = Math.max(score, SAME_NAME_NEARBY_FLOOR);
  // Far apart with a different name: nothing links them.
  if (meters > WEAK_DISTANCE_M && nameSim < NAME_MATCH) score = Math.min(score, 0.3);

  return { score: Math.round(score * 1000) / 1000, reasons };
}
