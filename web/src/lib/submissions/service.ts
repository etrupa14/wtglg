import "server-only";
import { and, count, eq, gt, inArray } from "drizzle-orm";
import type { z } from "zod";
import { categories, destinations, photos, places, submissions, type MatchCandidate } from "@/db/schema";
import { db } from "@/db";
import { writeAudit } from "../audit";
import { extractIdentifiers } from "../identity";
import { findMatches } from "../places";
import { createRateLimiter, type RateLimiter } from "../rate-limit";
import { SubmissionRateLimitError, SubmissionValidationError } from "./errors";
import {
  EDITABLE_FIELDS,
  editSchema,
  fieldErrorsOf,
  newPlaceSchema,
  reportSchema,
  type EditInput,
  type NewPlaceInput,
  type Relationship,
  type ReportInput,
  type ReportReason,
} from "./schemas";

const DAY_MS = 24 * 60 * 60 * 1000;
export const LIMITS = { perGuestPerDay: 5, perIpPerDay: 20 } as const;

/** Per-address cap. Process-local by design (see rate-limit.ts); the per-guest cap below is in the database. */
const ipLimiter: RateLimiter = createRateLimiter({ windowMs: DAY_MS, max: LIMITS.perIpPerDay });

export type SubmitContext = {
  /** The client address as seen by the proxy (clientIp(headers())). Omit when unknown. */
  ip?: string;
};

/** Payloads as stored in `submissions.payload`. Everything in them is visitor-supplied: render as text, never as HTML. */
export type NewPlacePayload = {
  name: string;
  destinationId: string;
  categoryId: string;
  lat: number;
  lng: number;
  area: string;
  address: string;
  description: string;
  why: string;
  links: string[];
  /** Imports only: the business's own phone, website and opening hours, typed by staff (also present in `links`). */
  phone?: string;
  website?: string;
  hours?: string;
};
export type EditPayload = { changes: Record<string, string | number>; note: string };
/**
 * A report. Removal requests (`owner_unlist`, `photo_removal`) also carry who is asking, so staff can verify
 * and reply; that is the only personal data a visitor gives us (see /privacy for how long it is kept).
 * `photos` lists photo ids of the place, or "all" (every approved photo at the time staff act on it).
 */
export type ReportPayload = {
  reason: ReportReason;
  note: string;
  /** `name` and `email` become null once the retention job has removed them (see lib/jobs/retention.ts). */
  requester?: { name: string | null; email: string | null; relationship: Relationship };
  photos?: string[] | "all";
};

function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fieldErrors = fieldErrorsOf(result.error);
    throw new SubmissionValidationError(Object.values(fieldErrors)[0] ?? "Check the form and try again.", fieldErrors);
  }
  return result.data;
}

/** Enforces both limits. Called after validation, so a typo doesn't use up a visitor's allowance. */
async function checkLimits(guestId: string, ctx: SubmitContext): Promise<void> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(submissions)
    .where(and(eq(submissions.guestId, guestId), gt(submissions.createdAt, new Date(Date.now() - DAY_MS))));
  if (n >= LIMITS.perGuestPerDay) throw new SubmissionRateLimitError();
  if (ctx.ip && !ipLimiter.allow(ctx.ip)) throw new SubmissionRateLimitError();
}

async function insertSubmission(
  kind: "new_place" | "edit" | "report",
  guestId: string,
  placeId: string | null,
  payload: Record<string, unknown>,
  matchCandidates: MatchCandidate[] = [],
): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(submissions)
      .values({ kind, origin: "community", placeId, payload, guestId, matchCandidates })
      .returning({ id: submissions.id });
    await writeAudit(tx, { actor: { type: "guest", id: guestId }, action: "submission.create", entityType: "submission", entityId: row.id, after: { kind, placeId } });
    return row;
  });
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Internal: a staff-made import row for the review queue (origin "import"). Runs in the caller's
 * transaction; validation, permission checks and match lookup are the caller's (see lib/imports).
 */
export async function insertImportSubmission(
  tx: Tx,
  staffId: string,
  sourceImportId: string,
  payload: NewPlacePayload,
  matchCandidates: MatchCandidate[],
): Promise<{ id: string }> {
  const [row] = await tx
    .insert(submissions)
    .values({ kind: "new_place", origin: "import", payload, staffId, sourceImportId, matchCandidates })
    .returning({ id: submissions.id });
  await writeAudit(tx, { actor: { type: "staff", id: staffId }, action: "submission.create", entityType: "submission", entityId: row.id, after: { kind: "new_place", origin: "import", sourceImportId } });
  return row;
}

/** An approved (public) place; the only kind visitors can edit or report. */
async function publicPlace(placeId: string) {
  const [place] = await db.select().from(places).where(and(eq(places.id, placeId), eq(places.status, "approved"))).limit(1);
  if (!place) throw new SubmissionValidationError("We couldn't find that place.", { place: "We couldn't find that place." });
  return place;
}

/** A visitor suggests a place that is not on the site. Held for review; never published directly. */
export async function submitNewPlace(input: NewPlaceInput, guestId: string, ctx: SubmitContext = {}): Promise<{ id: string }> {
  const data = parse(newPlaceSchema, input);

  const [destination] = await db.select({ id: destinations.id }).from(destinations).where(and(eq(destinations.id, data.destinationId), eq(destinations.isActive, true))).limit(1);
  if (!destination) throw new SubmissionValidationError("Pick a destination.", { destinationId: "Pick a destination." });
  const [category] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, data.categoryId)).limit(1);
  if (!category) throw new SubmissionValidationError("Pick a category.", { categoryId: "Pick a category." });

  await checkLimits(guestId, ctx);

  const identifiers = extractIdentifiers(data.links.join("\n"));
  const matches = await findMatches({
    name: data.name,
    lat: data.location.lat,
    lng: data.location.lng,
    address: data.address,
    destinationId: data.destinationId,
    identifiers,
  });
  const payload: NewPlacePayload = {
    name: data.name,
    destinationId: data.destinationId,
    categoryId: data.categoryId,
    lat: data.location.lat,
    lng: data.location.lng,
    area: data.area,
    address: data.address,
    description: data.description,
    why: data.why,
    links: data.links,
  };
  return insertSubmission("new_place", guestId, null, payload, matches.map((m) => ({ placeId: m.place.id, score: m.score, reasons: m.reasons })));
}

/** A visitor proposes corrections to a published place. Only fields that differ from the current ones are kept. */
export async function submitEdit(placeId: string, changes: EditInput["changes"], guestId: string, options: SubmitContext & { note?: string } = {}): Promise<{ id: string }> {
  const data = parse(editSchema, { changes, note: options.note });
  const place = await publicPlace(placeId);

  const diff: Record<string, string | number> = {};
  for (const field of EDITABLE_FIELDS) {
    const next = data.changes[field];
    if (next === undefined) continue;
    if (field === "name" && !next) continue; // a place always has a name
    if (next !== (place[field] ?? "")) diff[field] = next;
  }
  const pin = data.changes.location;
  if (pin && (pin.lat !== place.location.y || pin.lng !== place.location.x)) Object.assign(diff, { lat: pin.lat, lng: pin.lng });
  if (!Object.keys(diff).length) {
    throw new SubmissionValidationError("That's the same as what we already have.", { form: "That's the same as what we already have." });
  }

  await checkLimits(guestId, options);
  const payload: EditPayload = { changes: diff, note: data.note };
  return insertSubmission("edit", guestId, placeId, payload);
}

export type ReportOptions = SubmitContext & Omit<ReportInput, "reason">;

/**
 * A visitor flags a problem with a published place, or asks for it (or some of its photos) to be taken down.
 * One open report per guest, place, reason (and, for photo requests, the same photos).
 */
export async function submitReport(placeId: string, reason: ReportReason, guestId: string, options: ReportOptions = {}): Promise<{ id: string }> {
  const { ip, ...fields } = options;
  const data = parse(reportSchema, { ...fields, reason });
  await publicPlace(placeId);

  const requested = "photos" in data ? data.photos : undefined;
  if (Array.isArray(requested)) {
    const found = await db
      .select({ id: photos.id })
      .from(photos)
      .where(and(eq(photos.placeId, placeId), eq(photos.status, "approved"), inArray(photos.id, requested)));
    if (found.length !== new Set(requested).size) {
      throw new SubmissionValidationError("Pick one of this place's photos.", { photos: "Pick one of this place's photos." });
    }
  }

  const open = await db
    .select({ id: submissions.id, payload: submissions.payload })
    .from(submissions)
    .where(and(eq(submissions.kind, "report"), eq(submissions.status, "pending"), eq(submissions.guestId, guestId), eq(submissions.placeId, placeId)));
  const sameTarget = (p: Record<string, unknown>) => JSON.stringify(p.photos ?? null) === JSON.stringify(requested ?? null);
  const existing = open.find((s) => s.payload.reason === data.reason && sameTarget(s.payload));
  if (existing) return { id: existing.id };

  await checkLimits(guestId, { ip });
  const payload: ReportPayload = data;
  return insertSubmission("report", guestId, placeId, payload);
}
