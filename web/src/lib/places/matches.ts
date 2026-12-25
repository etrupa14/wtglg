import "server-only";
import { and, eq, inArray, notInArray, or, sql, type SQL } from "drizzle-orm";
import { places, placeIdentifiers } from "@/db/schema";
import {
  MIN_REPORTED_SCORE,
  WEAK_DISTANCE_M,
  identifiersFromFields,
  normalizeAddress,
  normalizeName,
  scoreMatch,
  type Identifier,
  type IdentifierFields,
  type PlaceFingerprint,
} from "../identity";
import { db, type Executor } from "./db";

export type MatchQuery = {
  name: string;
  lat: number;
  lng: number;
  address?: string;
  /** Narrows the name-only search to one destination (a wrong pin is still caught by name). */
  destinationId?: string;
  identifiers?: Identifier[];
  identifierFields?: IdentifierFields;
  /** A place to leave out, e.g. the one being edited. */
  excludePlaceId?: string;
};

export type PlaceMatch = {
  place: { id: string; name: string; slug: string; destinationId: string; status: string; address: string };
  score: number;
  reasons: string[];
};

/** Places in these states are never offered as "the same place": they are gone. */
export const NON_MATCHABLE_STATUSES = ["merged", "rejected"] as const;

/** Name-only candidates must be at least this similar (pg_trgm). Same-destination only. */
const NAME_ONLY_MIN_SIMILARITY = 0.5;
const MAX_CANDIDATES = 50;

/**
 * Likely duplicates of a place that is about to be created, best first.
 * Candidates come from three cheap queries (exact identifier, within 500 m, similar name in the same
 * destination) and are then ranked with scoreMatch.
 */
export async function findMatches(query: MatchQuery, options: { limit?: number; executor?: Executor } = {}): Promise<PlaceMatch[]> {
  const { limit = 10, executor = db } = options;
  const nameNormalized = normalizeName(query.name);
  const addressNormalized = normalizeAddress(query.address ?? "");
  const identifiers = [...(query.identifiers ?? []), ...identifiersFromFields(query.identifierFields ?? {})];
  const point = sql`ST_SetSRID(ST_MakePoint(${query.lng}, ${query.lat}), 4326)::geography`;

  const live = and(notInArray(places.status, [...NON_MATCHABLE_STATUSES]), query.excludePlaceId ? sql`${places.id} <> ${query.excludePlaceId}` : undefined);

  const nameClause: SQL | undefined = query.destinationId
    ? and(
        eq(places.destinationId, query.destinationId),
        sql`${places.nameNormalized} % ${nameNormalized}`, // uses the trigram index
        sql`similarity(${places.nameNormalized}, ${nameNormalized}) >= ${NAME_ONLY_MIN_SIMILARITY}`,
      )
    : undefined;

  const identifierClause = identifiers.length
    ? inArray(
        places.id,
        executor
          .select({ id: placeIdentifiers.placeId })
          .from(placeIdentifiers)
          .where(or(...identifiers.map((i) => and(eq(placeIdentifiers.kind, i.kind), eq(placeIdentifiers.valueNormalized, i.valueNormalized))))),
      )
    : undefined;

  const rows = await executor
    .select()
    .from(places)
    .where(and(live, or(identifierClause, sql`ST_DWithin(${places.location}::geography, ${point}, ${WEAK_DISTANCE_M})`, nameClause)))
    // The cap must cut the least likely candidates: identifier hits first, then the most similar names, then the nearest.
    .orderBy(
      identifierClause ? sql`case when ${identifierClause} then 0 else 1 end` : sql`0::int`,
      sql`similarity(${places.nameNormalized}, ${nameNormalized}) desc`,
      sql`ST_Distance(${places.location}::geography, ${point})`,
    )
    .limit(MAX_CANDIDATES);
  if (!rows.length) return [];

  const idRows = await executor
    .select()
    .from(placeIdentifiers)
    .where(
      inArray(
        placeIdentifiers.placeId,
        rows.map((r) => r.id),
      ),
    );
  const idsByPlace = Map.groupBy(idRows, (r) => r.placeId);

  const candidate: PlaceFingerprint = { nameNormalized, addressNormalized, location: { lat: query.lat, lng: query.lng }, identifiers };

  return rows
    .map((p) => {
      const { score, reasons } = scoreMatch(candidate, {
        nameNormalized: p.nameNormalized,
        addressNormalized: p.addressNormalized,
        location: { lat: p.location.y, lng: p.location.x },
        identifiers: (idsByPlace.get(p.id) ?? []).map((i) => ({ kind: i.kind, valueNormalized: i.valueNormalized })),
      });
      return {
        place: { id: p.id, name: p.name, slug: p.slug, destinationId: p.destinationId, status: p.status, address: p.address },
        score,
        reasons,
      };
    })
    .filter((m) => m.score >= MIN_REPORTED_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
