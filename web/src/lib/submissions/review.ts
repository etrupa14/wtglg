import "server-only";
import { and, asc, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { categories, destinations, guests, photos, placeIdentifiers, places, sourceImports, submissions } from "@/db/schema";
import { db } from "@/db";
import { writeAudit } from "../audit";
import { creditSuggester } from "../guests/suggesters";
import { extractIdentifiers } from "../identity";
import { PlacePermissionError, clearOwnerVerified, createPlace, hidePlace, updatePlace, type UpdatePlacePatch } from "../places";
import { revalidatePublicData } from "../data";
import { enqueueSeoRefresh } from "../seo/queue";
import { can, canAnywhere, type StaffActor } from "../permissions";
import { PhotoIntakeError, setPhotoStatus } from "../photos/intake";
import { previewUrlFor } from "../photos/admin";
import { SubmissionForbiddenError, SubmissionNotFoundError, SubmissionStateError, SubmissionValidationError } from "./errors";
import { decisionNoteSchema } from "./schemas";
import type { EditPayload, NewPlacePayload, ReportPayload } from "./service";

type SubmissionRow = typeof submissions.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const QUEUE_KINDS = ["new_place", "edit", "report"] as const;
export type QueueKind = (typeof QUEUE_KINDS)[number];

// ---------------------------------------------------------------- scoping

/** Destination a submission is about: the place's, or the one named in a new-place payload. */
const destinationExpr = sql<string | null>`coalesce(${places.destinationId}, case when ${submissions.payload}->>'destinationId' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (${submissions.payload}->>'destinationId')::uuid end)`;

/**
 * List-page filter for a staff member's destinations (none for admins and unscoped moderators). Lists are
 * filtered with this; every single record is still authorised with `can(...)`.
 */
function scopeOf(staff: StaffActor, column: SQL | typeof places.destinationId): SQL | undefined {
  const target = column as SQL;
  if (staff.role === "admin" || staff.scopedDestinationIds.length === 0) return undefined;
  return inArray(target, [...staff.scopedDestinationIds]);
}

function requireReviewer(staff: StaffActor) {
  if (!canAnywhere(staff, "submission.review")) throw new SubmissionForbiddenError();
}

// ---------------------------------------------------------------- reading

export type QueueItem = {
  id: string;
  kind: SubmissionRow["kind"];
  origin: SubmissionRow["origin"];
  status: SubmissionRow["status"];
  createdAt: Date;
  reviewedAt: Date | null;
  decisionNote: string | null;
  payload: Record<string, unknown>;
  matchCandidates: SubmissionRow["matchCandidates"];
  destinationId: string | null;
  destinationName: string | null;
  destinationSlug: string | null;
  place: { id: string; name: string; slug: string; status: string } | null;
  /** Imports only: the public post staff read. Staff-only; never render it outside /admin. */
  source: { platform: (typeof sourceImports.$inferSelect)["platform"]; url: string } | null;
  /** What the visitor told us about themselves, if anything. Unverified and staff-only. */
  guest: { nickname: string | null; email: string | null } | null;
};

export type QueueFilters = {
  kind?: QueueKind;
  /** Default "pending". */
  status?: SubmissionRow["status"];
  destinationId?: string;
  origin?: SubmissionRow["origin"];
  limit?: number;
  offset?: number;
};

const itemColumns = {
  id: submissions.id,
  kind: submissions.kind,
  origin: submissions.origin,
  status: submissions.status,
  createdAt: submissions.createdAt,
  reviewedAt: submissions.reviewedAt,
  decisionNote: submissions.decisionNote,
  payload: submissions.payload,
  matchCandidates: submissions.matchCandidates,
  destinationId: destinationExpr,
  destinationName: destinations.name,
  destinationSlug: destinations.slug,
  placeId: places.id,
  placeName: places.name,
  placeSlug: places.slug,
  placeStatus: places.status,
  sourcePlatform: sourceImports.platform,
  sourceUrl: sourceImports.url,
  guestNickname: guests.nickname,
  guestEmail: guests.email,
};

function baseQuery() {
  return db
    .select(itemColumns)
    .from(submissions)
    .leftJoin(places, eq(places.id, submissions.placeId))
    .leftJoin(destinations, eq(destinations.id, destinationExpr))
    .leftJoin(sourceImports, eq(sourceImports.id, submissions.sourceImportId))
    .leftJoin(guests, eq(guests.id, submissions.guestId));
}

type ItemRow = Awaited<ReturnType<typeof baseQuery>>[number];

function toItem(r: ItemRow): QueueItem {
  return {
    id: r.id, kind: r.kind, origin: r.origin, status: r.status, createdAt: r.createdAt, reviewedAt: r.reviewedAt,
    decisionNote: r.decisionNote, payload: r.payload, matchCandidates: r.matchCandidates,
    destinationId: r.destinationId, destinationName: r.destinationName, destinationSlug: r.destinationSlug,
    place: r.placeId ? { id: r.placeId, name: r.placeName!, slug: r.placeSlug!, status: r.placeStatus! } : null,
    source: r.sourcePlatform && r.sourceUrl ? { platform: r.sourcePlatform, url: r.sourceUrl } : null,
    guest: r.guestNickname || r.guestEmail ? { nickname: r.guestNickname, email: r.guestEmail } : null,
  };
}

/** Submissions the staff member may review, oldest first while pending (newest first once decided). */
export async function listQueue(staff: StaffActor, filters: QueueFilters = {}): Promise<{ items: QueueItem[]; total: number }> {
  requireReviewer(staff);
  const status = filters.status ?? "pending";
  const where = and(
    filters.kind ? eq(submissions.kind, filters.kind) : inArray(submissions.kind, [...QUEUE_KINDS]),
    eq(submissions.status, status),
    filters.destinationId ? eq(destinationExpr, filters.destinationId) : undefined,
    filters.origin ? eq(submissions.origin, filters.origin) : undefined,
    scopeOf(staff, destinationExpr),
  );
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
  const rows = await baseQuery()
    .where(where)
    .orderBy(status === "pending" ? asc(submissions.createdAt) : desc(submissions.createdAt))
    .limit(limit)
    .offset(Math.max(filters.offset ?? 0, 0));
  const [{ total }] = await db
    .select({ total: count() })
    .from(submissions)
    .leftJoin(places, eq(places.id, submissions.placeId))
    .where(where);
  return { items: rows.map(toItem), total };
}

export type QueueCounts = { new_place: number; edit: number; report: number; photos: number; pendingPlaces: number };

/** Pending work per tab, limited to the staff member's destinations. Photos and staff-created places are reviewed on their own pages. */
export async function queueCounts(staff: StaffActor): Promise<QueueCounts> {
  requireReviewer(staff);
  const bySubmissionKind = await db
    .select({ kind: submissions.kind, n: count() })
    .from(submissions)
    .leftJoin(places, eq(places.id, submissions.placeId))
    .where(and(eq(submissions.status, "pending"), inArray(submissions.kind, [...QUEUE_KINDS]), scopeOf(staff, destinationExpr)))
    .groupBy(submissions.kind);
  const [{ n: pendingPhotos }] = await db
    .select({ n: count() })
    .from(photos)
    .innerJoin(places, eq(places.id, photos.placeId))
    .where(and(eq(photos.status, "pending"), scopeOf(staff, places.destinationId)));
  const [{ n: pendingPlaces }] = await db
    .select({ n: count() })
    .from(places)
    .where(and(eq(places.status, "pending"), scopeOf(staff, places.destinationId)));
  const n = (kind: QueueKind) => bySubmissionKind.find((r) => r.kind === kind)?.n ?? 0;
  return { new_place: n("new_place"), edit: n("edit"), report: n("report"), photos: pendingPhotos, pendingPlaces };
}

export type PlaceSnapshot = {
  id: string; name: string; slug: string; status: string; destinationId: string; destinationSlug: string; categoryId: string;
  description: string; area: string; address: string; phone: string | null; website: string | null; hours: string | null; tip: string | null;
  lat: number; lng: number;
};

export type RequestPhoto = { id: string; status: string; credit: string; requested: boolean; previewUrl: string | null };

export type SubmissionDetail = {
  item: QueueItem;
  /** Likely duplicates, best first, with their current state (a candidate may have been merged or removed since). */
  candidates: { place: { id: string; name: string; slug: string; status: string; address: string; destinationSlug: string; destinationName: string }; score: number; reasons: string[] }[];
  /** The place an edit or report is about, as it is now. */
  place: PlaceSnapshot | null;
  /** Photo removal requests only: the place's photos, with the ones the requester named marked. */
  photos: RequestPhoto[];
  categories: { id: string; name: string }[];
};

async function destinationOf(executor: Pick<typeof db, "select">, row: SubmissionRow): Promise<string | null> {
  if (row.placeId) {
    const [place] = await executor.select({ destinationId: places.destinationId }).from(places).where(eq(places.id, row.placeId)).limit(1);
    return place?.destinationId ?? null;
  }
  const id = row.payload.destinationId;
  return typeof id === "string" ? id : null;
}

/** One submission with everything the review screen needs. Throws when it does not exist or is out of the staff member's scope. */
export async function getSubmission(id: string, staff: StaffActor): Promise<SubmissionDetail> {
  requireReviewer(staff);
  const [found] = await baseQuery().where(eq(submissions.id, id)).limit(1);
  if (!found) throw new SubmissionNotFoundError(id);
  const item = toItem(found);
  if (!can(staff, "submission.review", { destinationId: item.destinationId })) throw new SubmissionForbiddenError();

  const candidateIds = item.matchCandidates.map((c) => c.placeId);
  const candidateRows = candidateIds.length
    ? await db
        .select({ id: places.id, name: places.name, slug: places.slug, status: places.status, address: places.address, destinationSlug: destinations.slug, destinationName: destinations.name })
        .from(places)
        .innerJoin(destinations, eq(destinations.id, places.destinationId))
        .where(inArray(places.id, candidateIds))
    : [];
  const candidates = item.matchCandidates
    .flatMap((c) => {
      const place = candidateRows.find((p) => p.id === c.placeId);
      return place ? [{ place, score: c.score, reasons: c.reasons }] : [];
    })
    .sort((a, b) => b.score - a.score);

  let place: PlaceSnapshot | null = null;
  if (item.place) {
    const [p] = await db
      .select({ row: places, destinationSlug: destinations.slug })
      .from(places)
      .innerJoin(destinations, eq(destinations.id, places.destinationId))
      .where(eq(places.id, item.place.id))
      .limit(1);
    if (p) {
      const r = p.row;
      place = {
        id: r.id, name: r.name, slug: r.slug, status: r.status, destinationId: r.destinationId, destinationSlug: p.destinationSlug, categoryId: r.categoryId,
        description: r.description, area: r.area, address: r.address, phone: r.phone, website: r.website, hours: r.hours, tip: r.tip, lat: r.location.y, lng: r.location.x,
      };
    }
  }
  const cats = await db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.sortOrder), asc(categories.name));
  return { item, candidates, place, categories: cats, photos: await requestPhotos(item) };
}

/** For a photo removal request: every photo of the place that isn't already rejected (requested ones first). */
async function requestPhotos(item: QueueItem): Promise<RequestPhoto[]> {
  if (item.kind !== "report" || item.payload.reason !== "photo_removal" || !item.place) return [];
  const wanted = item.payload.photos;
  const rows = await db
    .select({ id: photos.id, status: photos.status, credit: photos.credit, variants: photos.variants, storageKey: photos.storageKey })
    .from(photos)
    .where(eq(photos.placeId, item.place.id))
    .orderBy(desc(photos.isCover), asc(photos.createdAt));
  const isWanted = (id: string, status: string) => (wanted === "all" ? status === "approved" : Array.isArray(wanted) && wanted.includes(id));
  const list = await Promise.all(
    rows
      .filter((r) => r.status !== "rejected" || isWanted(r.id, r.status))
      .map(async (r) => ({ id: r.id, status: r.status, credit: r.credit, requested: isWanted(r.id, r.status), previewUrl: await previewUrlFor(r, 480) })),
  );
  return list.sort((a, b) => Number(b.requested) - Number(a.requested));
}

// ---------------------------------------------------------------- deciding

/** Locks the submission, checks the staff member may review it and that it is still open. */
async function lockForReview(tx: Tx, id: string, staff: StaffActor): Promise<{ row: SubmissionRow; destinationId: string | null }> {
  requireReviewer(staff);
  const [row] = await tx.select().from(submissions).where(eq(submissions.id, id)).for("update");
  if (!row) throw new SubmissionNotFoundError(id);
  const destinationId = await destinationOf(tx, row);
  if (!can(staff, "submission.review", { destinationId })) throw new SubmissionForbiddenError();
  if (row.kind === "photo") throw new SubmissionStateError("Photos are reviewed on the photos page.");
  if (row.status !== "pending") throw new SubmissionStateError(`This was already ${row.status}.`);
  return { row, destinationId };
}

async function decide(tx: Tx, row: SubmissionRow, staff: StaffActor, status: "approved" | "rejected" | "merged", extra: { note?: string | null; placeId?: string | null; after?: Record<string, unknown> } = {}) {
  await tx
    .update(submissions)
    .set({ status, reviewedById: staff.id, reviewedAt: new Date(), decisionNote: extra.note ?? null, ...(extra.placeId ? { placeId: extra.placeId } : {}) })
    .where(eq(submissions.id, row.id));
  await writeAudit(tx, {
    actor: { type: "staff", id: staff.id },
    action: `submission.${status === "approved" ? "approve" : status === "rejected" ? "reject" : "merge"}`,
    entityType: "submission",
    entityId: row.id,
    before: { status: row.status },
    after: { status, kind: row.kind, placeId: extra.placeId ?? row.placeId, note: extra.note ?? null, ...extra.after },
  });
}

/** Turns a place-service permission failure into ours; everything else is the caller's to handle. */
async function asReviewer<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof PlacePermissionError) throw new SubmissionForbiddenError();
    throw err;
  }
}

/** Photo moderation failures (no photo.approve for the destination, photo gone) in reviewer terms. */
async function asPhotoReviewer<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof PhotoIntakeError) {
      if (err.code === "forbidden") throw new SubmissionForbiddenError();
      throw new SubmissionValidationError(err.message);
    }
    throw err;
  }
}

/** Apply an approved change set. Partial patches leave unmentioned fields untouched (tested in places). */
async function patchKeepingText(placeId: string, patch: UpdatePlacePatch, staff: StaffActor) {
  return updatePlace(placeId, patch, staff);
}

const NEW_PLACE_FIELDS = ["destinationId", "categoryId", "name", "description", "area", "address", "lat", "lng", "phone", "website", "hours", "tip", "isHiddenGem", "isCommunityPick"] as const;
const EDIT_FIELDS = ["categoryId", "name", "description", "area", "address", "lat", "lng", "phone", "website", "hours", "tip"] as const;

function pick<K extends string>(source: Record<string, unknown> | undefined, keys: readonly K[]): Partial<Record<K, unknown>> {
  const out: Partial<Record<K, unknown>> = {};
  for (const k of keys) if (source && source[k] !== undefined) out[k] = source[k];
  return out;
}

/**
 * Accepts a submission.
 * - new_place: creates the place as approved (published). `overrides` are the staff member's edits to the
 *   submitted fields; they win over the visitor's values.
 * - edit: applies the visitor's changes to the place. `overrides`, when given, replace the change set
 *   (that is how staff approve only part of an edit).
 * - report: marks it handled; `{ hidePlace: true }` also takes the place off the public site (an owner's
 *   unlisting request) and `{ removePhotoIds }` rejects those photos of the place (a photo removal request:
 *   they stop being served at once). Each needs the matching permission (place.approve / photo.approve).
 *
 * Everything is checked against `submission.review` for the submission's destination first. The place
 * service runs its own transactions, so the submission row stays locked (a second reviewer waits, then sees it decided)
 * until the place change is done and the decision is recorded.
 */
export async function approveSubmission(id: string, staff: StaffActor, overrides?: Record<string, unknown>): Promise<{ placeId: string | null }> {
  // Destinations whose public pages change after the commit (only set where the place service doesn't revalidate itself).
  let revalidate: string[] = [];
  const result = await db.transaction(async (tx) => {
    const { row } = await lockForReview(tx, id, staff);

    if (row.kind === "new_place") {
      const p = row.payload as NewPlacePayload;
      const input = {
        destinationId: p.destinationId,
        categoryId: p.categoryId,
        name: p.name,
        description: p.description || p.why,
        area: p.area,
        address: p.address,
        lat: p.lat,
        lng: p.lng,
        isCommunityPick: row.origin === "community",
        ...pick(overrides, NEW_PLACE_FIELDS),
      };
      const created = await asReviewer(() =>
        createPlace({ ...input, identifiers: extractIdentifiers((p.links ?? []).join("\n")) } as Parameters<typeof createPlace>[0], { type: "staff", staff, approve: true }),
      );
      await decide(tx, row, staff, "approved", { placeId: created.id });
      await creditSuggester(tx, row.guestId, created.id);
      return { placeId: created.id };
    }

    if (row.kind === "edit") {
      const changes = overrides ? pick(overrides, EDIT_FIELDS) : pick((row.payload as EditPayload).changes, EDIT_FIELDS);
      if (!row.placeId) throw new SubmissionStateError("The place for this edit no longer exists.");
      if (!Object.keys(changes).length) throw new SubmissionValidationError("There is nothing to apply. Reject it instead.");
      await asReviewer(() => patchKeepingText(row.placeId!, changes as UpdatePlacePatch, staff));
      await decide(tx, row, staff, "approved", { after: { changes } });
      return { placeId: row.placeId };
    }

    // report
    if (!row.placeId) throw new SubmissionStateError("The place for this report no longer exists.");
    const report = row.payload as ReportPayload;
    const hide = overrides?.hidePlace === true;
    const removePhotoIds = Array.isArray(overrides?.removePhotoIds) ? [...new Set(overrides.removePhotoIds.filter((v): v is string => typeof v === "string"))] : [];
    if (removePhotoIds.length) {
      const own = await tx.select({ id: photos.id }).from(photos).where(and(eq(photos.placeId, row.placeId), inArray(photos.id, removePhotoIds)));
      if (own.length !== removePhotoIds.length) throw new SubmissionValidationError("Those photos aren't this place's.");
      for (const photoId of removePhotoIds) await asPhotoReviewer(() => setPhotoStatus(photoId, "rejected", staff));
    }
    if (hide) await asReviewer(() => hidePlace(row.placeId!, staff, report.reason === "owner_unlist" ? "Owner asked to be unlisted" : `Report: ${report.reason}`));
    // The owner asked to be taken off: whatever staff do with the page, it no longer carries "Owner verified".
    const ownerCleared = report.reason === "owner_unlist" ? await clearOwnerVerified(tx, row.placeId, { type: "staff", id: staff.id }, "owner_unlist_request") : false;
    await decide(tx, row, staff, "approved", { note: typeof overrides?.note === "string" && overrides.note.trim() ? overrides.note.trim().slice(0, 500) : null, after: { hidden: hide, photosRemoved: removePhotoIds, ...(ownerCleared ? { ownerVerifiedCleared: true } : {}) } });
    if (ownerCleared && !hide) {
      const [d] = await tx.select({ slug: destinations.slug }).from(places).innerJoin(destinations, eq(destinations.id, places.destinationId)).where(eq(places.id, row.placeId));
      if (d) revalidate = [d.slug];
    }
    return { placeId: row.placeId };
  });
  if (revalidate.length) revalidatePublicData(revalidate);
  // Reports can hide a place, remove photos or clear Owner verified: the SEO job settles scores and pages.
  if (result.placeId) await enqueueSeoRefresh({ placeIds: [result.placeId] });
  return result;
}

/** Declines a submission. The note is required and kept with the decision. */
export async function rejectSubmission(id: string, staff: StaffActor, note: string): Promise<void> {
  const parsed = decisionNoteSchema.safeParse(note);
  if (!parsed.success) throw new SubmissionValidationError(parsed.error.issues[0].message, { note: parsed.error.issues[0].message });
  await db.transaction(async (tx) => {
    const { row } = await lockForReview(tx, id, staff);
    await decide(tx, row, staff, "rejected", { note: parsed.data });
  });
}

/**
 * Folds a suggested new place into an existing one instead of creating a duplicate: the links it
 * carried become identifiers of the target (those another place already owns are skipped) and
 * empty fields on the target are filled from it. The submission ends as `merged`, pointing at the target.
 */
export async function mergeSubmission(id: string, staff: StaffActor, targetPlaceId: string, note?: string): Promise<{ identifiersAdded: number; filled: string[] }> {
  return db.transaction(async (tx) => {
    const { row } = await lockForReview(tx, id, staff);
    if (row.kind !== "new_place") throw new SubmissionStateError("Only suggested new places can be merged into an existing place.");

    const [target] = await tx.select().from(places).where(eq(places.id, targetPlaceId)).limit(1);
    if (!target) throw new SubmissionValidationError("That place no longer exists.");
    if (target.status === "merged" || target.status === "rejected") throw new SubmissionStateError(`That place is ${target.status}; pick the surviving one.`);
    if (!can(staff, "submission.review", { destinationId: target.destinationId })) throw new SubmissionForbiddenError();

    const p = row.payload as NewPlacePayload;
    // Fill the gaps first: the place service locks the target row, so it must run before this transaction
    // takes any lock on that row (inserting an identifier would).
    const patch: UpdatePlacePatch = {};
    if (!target.description && (p.description || p.why)) patch.description = p.description || p.why;
    // Only when the place has no neighbourhood yet (the text is matched to one by name or alias).
    if (!target.area && !target.neighbourhoodId && p.area) patch.area = p.area;
    if (!target.address && p.address) patch.address = p.address;
    const filled = Object.keys(patch);
    if (filled.length) await asReviewer(() => patchKeepingText(target.id, patch, staff));

    const identifiers = extractIdentifiers((p.links ?? []).join("\n"));
    const added = identifiers.length
      ? await tx.insert(placeIdentifiers).values(identifiers.map((i) => ({ placeId: target.id, ...i }))).onConflictDoNothing().returning({ id: placeIdentifiers.id })
      : [];

    await decide(tx, row, staff, "merged", { note: note?.trim() || null, placeId: target.id, after: { identifiersAdded: added.length, filled } });
    return { identifiersAdded: added.length, filled };
  });
}
