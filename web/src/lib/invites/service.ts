import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, ne, notExists, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  auditLog,
  businessInvitePhotos,
  businessInvites,
  categories,
  destinations,
  photoPermissions,
  photos,
  placeIdentifiers,
  placeTags,
  places,
  staffScopes,
  submissions,
  tagGroups,
  tags,
  user,
  type BusinessRequestedChanges,
  neighbourhoods,
} from "@/db/schema";
import { writeAudit } from "@/lib/audit";
import { can, type StaffActor } from "@/lib/permissions";
import { previewUrlFor } from "@/lib/photos/admin";
import { PhotoIntakeError, confirmPhotoUploaded, requestGuestPhotoUpload, setPhotoStatus, type PhotoUploadRequest } from "@/lib/photos/intake";
import { InvalidPlaceStateError, PlaceNotFoundError, PlacePermissionError, afterPlaceHidden, approvePlace, canOwnerVerify, clearOwnerVerified, hidePlace, hidePlaceForBusiness, setOwnerVerified } from "@/lib/places";
import { revalidatePublicData } from "@/lib/data";
import { enqueueSeoRefresh } from "@/lib/seo/queue";
import { createRateLimiter, type RateLimiter } from "@/lib/rate-limit";
import { ATTENTION_LABEL, type AttentionReason } from "./attention";
import { INVITE_KINDS, inviteMessages, type InviteKind, type InviteMessages } from "./messages";
import { CHANGE_FIELDS, fieldErrorsOf, respondSchema, type ChangeField, type Decision, type RespondInput, type ResponderRole } from "./schemas";
import { hashToken, isTokenShaped, newToken, sameDigest } from "./token";

// ---------------------------------------------------------------- types, errors, limits

export const INVITE_TTL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_PHOTOS = 30;

export type InviteStatus = (typeof businessInvites.$inferSelect)["status"];
type InviteRow = typeof businessInvites.$inferSelect;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const ACTIVE: InviteStatus[] = ["sent", "opened"];
const isActive = (s: InviteStatus) => ACTIVE.includes(s);

export type InviteErrorCode = "not_found" | "expired" | "revoked" | "answered" | "forbidden" | "invalid" | "rate_limited" | "place_unavailable";

export class InviteError extends Error {
  constructor(
    readonly code: InviteErrorCode,
    message: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "InviteError";
  }
}

export const LIMITS = {
  /** Answers per link per hour (one is the norm; a few allow for a retry after a validation error). */
  respondPerTokenPerHour: 10,
  /** Photo uploads per link per day. */
  uploadsPerTokenPerDay: 20,
  /** Any preview-page action per client address per hour. */
  actionsPerIpPerHour: 60,
} as const;

// Process-local, like the other limiters (see lib/rate-limit.ts). Keyed by the token hash, never the token.
const respondLimiter: RateLimiter = createRateLimiter({ windowMs: HOUR_MS, max: LIMITS.respondPerTokenPerHour });
const uploadLimiter: RateLimiter = createRateLimiter({ windowMs: DAY_MS, max: LIMITS.uploadsPerTokenPerDay });
const ipLimiter: RateLimiter = createRateLimiter({ windowMs: HOUR_MS, max: LIMITS.actionsPerIpPerHour });

export type RequestContext = { ip?: string };

function checkIp(ctx: RequestContext) {
  if (ctx.ip && !ipLimiter.allow(ctx.ip)) throw new InviteError("rate_limited", "Too many tries from this connection. Please wait a little and try again.");
}

/** sent/opened past its expiry counts as expired, whether or not the row was updated yet. */
export function effectiveStatus(row: Pick<InviteRow, "status" | "expiresAt">, now = new Date()): InviteStatus {
  return isActive(row.status) && row.expiresAt.getTime() <= now.getTime() ? "expired" : row.status;
}

// ---------------------------------------------------------------- lookups

/**
 * The invite for a raw token, or null. Malformed tokens never reach the database; the lookup is by hash
 * (unique index), and the stored digest is compared again in constant time.
 */
async function findByToken(executor: Pick<typeof db, "select">, token: unknown, lock = false): Promise<InviteRow | null> {
  if (!isTokenShaped(token)) return null;
  const hash = hashToken(token);
  const base = executor.select().from(businessInvites).where(eq(businessInvites.tokenHash, hash));
  const [row] = lock ? await base.for("update").limit(1) : await base.limit(1);
  return row && sameDigest(row.tokenHash, hash) ? row : null;
}

/** Throws unless the invite can still be answered; marks it expired on the way when its time is up. */
async function assertOpen(tx: Tx, row: InviteRow | null): Promise<InviteRow> {
  if (!row) throw new InviteError("not_found", "This link isn't valid.");
  const status = effectiveStatus(row);
  if (status === "expired") {
    if (row.status !== "expired") await tx.update(businessInvites).set({ status: "expired" }).where(eq(businessInvites.id, row.id));
    throw new InviteError("expired", "This link has expired.");
  }
  if (status === "revoked") throw new InviteError("revoked", "This link was withdrawn.");
  if (!isActive(status)) throw new InviteError("answered", "You've already answered. Thank you!");
  return row;
}

/**
 * Runs `work` in a transaction that starts with `assertOpen`. An "expired" refusal still commits, so the
 * row is marked expired, and is thrown after the commit. Other errors roll back as usual.
 */
async function inOpenInvite<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  const result = await db.transaction(async (tx) => {
    try {
      return { ok: true as const, value: await work(tx) };
    } catch (err) {
      if (err instanceof InviteError && err.code === "expired") return { ok: false as const, err };
      throw err;
    }
  });
  if (!result.ok) throw result.err;
  return result.value;
}

/** A staff actor for the invite's creator, fresh from the database (role, status and scopes as they are now). */
async function loadActor(staffId: string | null): Promise<StaffActor | null> {
  if (!staffId) return null;
  const [row] = await db.select({ id: user.id, role: user.role, status: user.status }).from(user).where(eq(user.id, staffId)).limit(1);
  if (!row) return null;
  const scopes = await db.select({ id: staffScopes.destinationId }).from(staffScopes).where(eq(staffScopes.staffId, staffId));
  return { ...row, scopedDestinationIds: scopes.map((s) => s.id) };
}

async function placeOf(placeId: string) {
  const [row] = await db
    .select({ place: places, destinationSlug: destinations.slug, destinationName: destinations.name, categorySlug: categories.slug, categoryName: categories.name, neighbourhoodName: neighbourhoods.name })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .innerJoin(categories, eq(categories.id, places.categoryId))
    .leftJoin(neighbourhoods, eq(neighbourhoods.id, places.neighbourhoodId))
    .where(eq(places.id, placeId))
    .limit(1);
  return row ?? null;
}

const system = { type: "system" as const };

// ---------------------------------------------------------------- staff: create, revoke, list

const createSchema = z.object({
  /** "ask_first" (the place isn't public yet) or "published" (it's live already). */
  kind: z.enum(INVITE_KINDS).default("ask_first"),
  photoIds: z.array(z.uuid()).max(MAX_PHOTOS, `Pick up to ${MAX_PHOTOS} photos.`).default([]),
  autoPublish: z.boolean().default(true),
  /** Site origin for the link, e.g. "https://wtggrlg.com". */
  baseUrl: z.url({ protocol: /^https?$/ }),
});

export type CreatedInvite = {
  id: string;
  kind: InviteKind;
  /** The only time the raw link exists. Show it once; it can't be recovered. */
  link: string;
  tokenHint: string;
  expiresAt: Date;
  messages: InviteMessages;
};

/**
 * Staff ask the business for permission: a private preview link for one place, with the photos staff would
 * like to use. Any open invite for the place is revoked first (one active link per place).
 * Needs `place.edit` for the place's destination.
 *
 * The scenario must match the place as it is now:
 * - "published" only for a live place (approved; not hidden, pending, rejected or merged). Its link never
 *   publishes anything, so auto-publish is off.
 * - "ask_first" only for a place that isn't live: its message promises "nothing's public yet".
 */
export async function createInvite(staff: StaffActor, placeId: string, input: z.input<typeof createSchema>): Promise<CreatedInvite> {
  if (!z.uuid().safeParse(placeId).success) throw new InviteError("not_found", "Place not found.");
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) throw new InviteError("invalid", parsed.error.issues[0]?.message ?? "Check the form.");
  const { kind, photoIds, baseUrl } = parsed.data;
  const autoPublish = kind === "published" ? false : parsed.data.autoPublish;
  const wanted = [...new Set(photoIds)];
  const { token, hash, hint } = newToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * DAY_MS);

  const { id, placeName, area } = await db.transaction(async (tx) => {
    // Lock the place: two staff creating links at once can't both end up active.
    const [place] = await tx.select().from(places).where(eq(places.id, placeId)).for("update");
    if (!place) throw new InviteError("not_found", "Place not found.");
    if (!can(staff, "place.edit", { destinationId: place.destinationId })) throw new InviteError("forbidden", "You can't ask on behalf of this destination.");
    if (place.status === "merged" || place.status === "rejected") throw new InviteError("place_unavailable", `This place is ${place.status}; it can't be sent for approval.`);
    if (kind === "published" && place.status !== "approved") {
      throw new InviteError("place_unavailable", `This place isn't live (it's ${place.status}), so "Already published" doesn't fit. Use "Ask first".`);
    }
    if (kind === "ask_first" && place.status === "approved") {
      throw new InviteError("place_unavailable", `This place is already live, so "Ask first" would promise nothing's public. Use "Already published".`);
    }

    if (wanted.length) {
      const found = await tx
        .select({ id: photos.id })
        .from(photos)
        .where(and(eq(photos.placeId, placeId), inArray(photos.id, wanted), ne(photos.status, "rejected")));
      if (found.length !== wanted.length) throw new InviteError("invalid", "Some of those photos aren't this place's (or were rejected).");
    }

    const revoked = await tx
      .update(businessInvites)
      .set({ status: "revoked" })
      .where(and(eq(businessInvites.placeId, placeId), inArray(businessInvites.status, ACTIVE)))
      .returning({ id: businessInvites.id });
    for (const r of revoked) {
      await writeAudit(tx, { actor: { type: "staff", id: staff.id }, action: "business_invite.revoke", entityType: "business_invite", entityId: r.id, after: { status: "revoked", reason: "replaced" } });
    }

    const [created] = await tx
      .insert(businessInvites)
      .values({ placeId, kind, tokenHash: hash, tokenHint: hint, autoPublish, createdById: staff.id, expiresAt })
      .returning({ id: businessInvites.id });
    if (wanted.length) await tx.insert(businessInvitePhotos).values(wanted.map((photoId) => ({ inviteId: created.id, photoId })));
    await writeAudit(tx, {
      actor: { type: "staff", id: staff.id },
      action: "business_invite.create",
      entityType: "business_invite",
      entityId: created.id,
      after: { placeId, kind, photoIds: wanted, autoPublish, tokenHint: hint, expiresAt: expiresAt.toISOString(), replaced: revoked.map((r) => r.id) },
    });
    const [destination] = await tx.select({ name: destinations.name }).from(destinations).where(eq(destinations.id, place.destinationId));
    const [hood] = place.neighbourhoodId ? await tx.select({ name: neighbourhoods.name }).from(neighbourhoods).where(eq(neighbourhoods.id, place.neighbourhoodId)) : [];
    // The neighbourhood ("Buting"), else the legacy area text, else the city.
    return { id: created.id, placeName: place.name, area: hood?.name || place.area || destination?.name || "" };
  });

  const link = `${baseUrl.replace(/\/$/, "")}/preview/${token}`;
  return { id, kind, link, tokenHint: hint, expiresAt, messages: inviteMessages({ kind, placeName, link, days: INVITE_TTL_DAYS, area }) };
}

/** Withdraws an open link; the business then sees "this link was withdrawn". Needs `place.edit`. */
export async function revokeInvite(staff: StaffActor, inviteId: string): Promise<void> {
  if (!z.uuid().safeParse(inviteId).success) throw new InviteError("not_found", "Invite not found.");
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(businessInvites).where(eq(businessInvites.id, inviteId)).for("update");
    if (!row) throw new InviteError("not_found", "Invite not found.");
    const [place] = await tx.select({ destinationId: places.destinationId }).from(places).where(eq(places.id, row.placeId));
    if (!can(staff, "place.edit", { destinationId: place?.destinationId })) throw new InviteError("forbidden", "You can't manage this place.");
    if (!isActive(row.status)) throw new InviteError("answered", `This link is already ${row.status}.`);
    await tx.update(businessInvites).set({ status: "revoked" }).where(eq(businessInvites.id, inviteId));
    await writeAudit(tx, { actor: { type: "staff", id: staff.id }, action: "business_invite.revoke", entityType: "business_invite", entityId: inviteId, before: { status: row.status }, after: { status: "revoked" } });
  });
}

/** Staff dealt with what the answer needed (published, hid, approved photos...). Needs `place.edit`. */
export async function markInviteHandled(staff: StaffActor, inviteId: string): Promise<void> {
  if (!z.uuid().safeParse(inviteId).success) throw new InviteError("not_found", "Invite not found.");
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(businessInvites).where(eq(businessInvites.id, inviteId)).for("update");
    if (!row) throw new InviteError("not_found", "Invite not found.");
    const [place] = await tx.select({ destinationId: places.destinationId }).from(places).where(eq(places.id, row.placeId));
    if (!can(staff, "place.edit", { destinationId: place?.destinationId })) throw new InviteError("forbidden", "You can't manage this place.");
    if (!row.attention.length) return;
    await tx.update(businessInvites).set({ attention: [] }).where(eq(businessInvites.id, inviteId));
    await writeAudit(tx, { actor: { type: "staff", id: staff.id }, action: "business_invite.handled", entityType: "business_invite", entityId: inviteId, before: { attention: row.attention }, after: { attention: [] } });
  });
}

export type InvitePhoto = { photoId: string; decision: "pending" | "approved" | "declined"; uploadedByBusiness: boolean; status: "pending" | "approved" | "rejected" | null; previewUrl: string | null };

export type InviteSummary = {
  id: string;
  kind: InviteKind;
  status: InviteStatus;
  autoPublish: boolean;
  tokenHint: string;
  createdAt: Date;
  createdByName: string | null;
  expiresAt: Date;
  openedAt: Date | null;
  respondedAt: Date | null;
  responder: { name: string; role: ResponderRole | null; contact: string } | null;
  note: string | null;
  requestedChanges: BusinessRequestedChanges | null;
  submissionId: string | null;
  attention: AttentionReason[];
  photos: InvitePhoto[];
};

/** Every invite of a place, newest first, with photos and responder details. Needs `place.edit`. */
export async function listInvitesForPlace(staff: StaffActor, placeId: string): Promise<InviteSummary[]> {
  if (!z.uuid().safeParse(placeId).success) return [];
  const [place] = await db.select({ destinationId: places.destinationId }).from(places).where(eq(places.id, placeId)).limit(1);
  if (!place || !can(staff, "place.edit", { destinationId: place.destinationId })) throw new InviteError("forbidden", "You can't manage this place.");
  const rows = await db
    .select({ invite: businessInvites, createdByName: user.name })
    .from(businessInvites)
    .leftJoin(user, eq(user.id, businessInvites.createdById))
    .where(eq(businessInvites.placeId, placeId))
    .orderBy(desc(businessInvites.createdAt))
    .limit(20);
  if (!rows.length) return [];
  const photoRows = await db
    .select({
      inviteId: businessInvitePhotos.inviteId,
      photoId: businessInvitePhotos.photoId,
      decision: businessInvitePhotos.decision,
      uploadedByBusiness: businessInvitePhotos.uploadedByBusiness,
      status: photos.status,
      variants: photos.variants,
      storageKey: photos.storageKey,
    })
    .from(businessInvitePhotos)
    .innerJoin(photos, eq(photos.id, businessInvitePhotos.photoId))
    .where(inArray(businessInvitePhotos.inviteId, rows.map((r) => r.invite.id)))
    .orderBy(asc(photos.createdAt));
  const withUrls = await Promise.all(
    photoRows.map(async (p) => ({ ...p, previewUrl: await previewUrlFor({ variants: p.variants, storageKey: p.storageKey }, 320) })),
  );
  const byInvite = Map.groupBy(withUrls, (p) => p.inviteId);
  return rows.map(({ invite: r, createdByName }) => ({
    id: r.id,
    kind: r.kind,
    status: effectiveStatus(r),
    autoPublish: r.autoPublish,
    tokenHint: r.tokenHint,
    createdAt: r.createdAt,
    createdByName,
    expiresAt: r.expiresAt,
    openedAt: r.openedAt,
    respondedAt: r.respondedAt,
    responder: r.responderName ? { name: r.responderName, role: r.responderRole, contact: r.responderContact ?? "" } : null,
    note: r.responseNote,
    requestedChanges: r.requestedChanges,
    submissionId: r.submissionId,
    attention: r.attention.filter((a): a is AttentionReason => a in ATTENTION_LABEL),
    photos: (byInvite.get(r.id) ?? []).map((p) => ({ photoId: p.photoId, decision: p.decision, uploadedByBusiness: p.uploadedByBusiness, status: p.status, previewUrl: p.previewUrl })),
  }));
}

// ---------------------------------------------------------------- the business: preview, open, respond, upload

export type PreviewPhoto = { id: string; src: string | null; ratio: number; caption: string; uploadedByBusiness: boolean };

export type Preview =
  | { state: "not_found" }
  | { state: "expired"; placeName: string }
  | { state: "revoked"; placeName: string }
  | {
      state: "answered";
      kind: InviteKind;
      placeName: string;
      decision: Decision;
      respondedAt: Date | null;
      /** The place is public now. */
      published: boolean;
      /** Photos the business OK'd that are public now. */
      photosPublished: number;
    }
  | {
      state: "open";
      kind: InviteKind;
      /** The public page ("/pasig/yohannes-cafe") while the place is live; null otherwise. */
      liveUrl: string | null;
      expiresAt: Date;
      autoPublish: boolean;
      place: {
        id: string;
        name: string;
        categorySlug: string;
        categoryName: string;
        destinationName: string;
        area: string;
        address: string;
        description: string;
        phone: string | null;
        website: string | null;
        hours: string | null;
        tip: string | null;
        location: { lat: number; lng: number };
        labels: { slug: string; label: string; icon: string | null }[];
        isHiddenGem: boolean;
      };
      /** Photos staff would like to use (the business picks which are OK). */
      photos: PreviewPhoto[];
      /** Photos the business already uploaded with this link. */
      uploads: PreviewPhoto[];
    };

/**
 * Photos our team added after an open link was made: they join it, so a link sent early doesn't stay without photos.
 * Photos that existed when the link was made and were left out stay out, and a collaborator's photo waits until
 * staff approved it (the business's yes would otherwise publish it unreviewed).
 */
function latePhotos(executor: Pick<typeof db, "select">, invite: Pick<InviteRow, "id" | "placeId" | "createdAt">) {
  return executor
    .select({ photo: photos })
    .from(photos)
    .innerJoin(user, eq(user.id, photos.submittedByStaffId))
    .where(
      and(
        eq(photos.placeId, invite.placeId),
        // Compared in the database: a JS date drops the microseconds, so a photo from just before the link could look newer.
        gt(photos.createdAt, executor.select({ at: businessInvites.createdAt }).from(businessInvites).where(eq(businessInvites.id, invite.id))),
        isNotNull(photos.processedAt),
        ne(photos.status, "rejected"),
        or(eq(photos.status, "approved"), ne(user.role, "collaborator")),
        notExists(executor.select({ id: businessInvitePhotos.photoId }).from(businessInvitePhotos).where(and(eq(businessInvitePhotos.inviteId, invite.id), eq(businessInvitePhotos.photoId, photos.id)))),
      ),
    )
    .orderBy(desc(photos.isCover), asc(photos.sortOrder), asc(photos.createdAt))
    .limit(MAX_PHOTOS);
}

/**
 * Everything the preview page shows for a token. Read-only (opening is recorded separately, from the
 * browser, so link-preview bots don't count as "opened"). Photos are private, so their URLs are short-lived.
 */
export async function getPreview(token: string): Promise<Preview> {
  const row = await findByToken(db, token);
  if (!row) return { state: "not_found" };
  const found = await placeOf(row.placeId);
  if (!found) return { state: "not_found" };
  const status = effectiveStatus(row);
  if (status === "expired") return { state: "expired", placeName: found.place.name };
  if (status === "revoked") return { state: "revoked", placeName: found.place.name };
  if (!isActive(status)) {
    const shown = await db
      .select({ id: photos.id })
      .from(businessInvitePhotos)
      .innerJoin(photos, eq(photos.id, businessInvitePhotos.photoId))
      .where(and(eq(businessInvitePhotos.inviteId, row.id), eq(businessInvitePhotos.decision, "approved"), eq(businessInvitePhotos.uploadedByBusiness, false), eq(photos.status, "approved")));
    const decision: Decision = status === "approved" ? "approve" : status === "changes_requested" ? "changes" : "decline";
    return { state: "answered", kind: row.kind, placeName: found.place.name, decision, respondedAt: row.respondedAt, published: found.place.status === "approved", photosPublished: shown.length };
  }

  const p = found.place;
  const [offeredRows, late, labels] = await Promise.all([
    db
      .select({ photo: photos, uploadedByBusiness: businessInvitePhotos.uploadedByBusiness })
      .from(businessInvitePhotos)
      .innerJoin(photos, eq(photos.id, businessInvitePhotos.photoId))
      .where(and(eq(businessInvitePhotos.inviteId, row.id), ne(photos.status, "rejected")))
      .orderBy(desc(photos.isCover), asc(photos.sortOrder), asc(photos.createdAt)),
    latePhotos(db, row),
    db
      .select({ slug: tags.slug, label: tags.label, icon: tags.icon })
      .from(placeTags)
      .innerJoin(tags, eq(tags.id, placeTags.tagId))
      .innerJoin(tagGroups, eq(tagGroups.id, tags.groupId))
      .where(and(eq(placeTags.placeId, p.id), eq(tags.active, true)))
      .orderBy(asc(tagGroups.sortOrder), asc(tags.sortOrder), asc(tags.label)),
  ]);
  const photoRows = [...offeredRows, ...late.map(({ photo }) => ({ photo, uploadedByBusiness: false }))];
  const toPreview = async ({ photo, uploadedByBusiness }: (typeof photoRows)[number]): Promise<PreviewPhoto> => ({
    id: photo.id,
    src: await previewUrlFor(photo, 960),
    ratio: photo.width && photo.height ? Math.round((photo.height / photo.width) * 1000) / 1000 : 0.75,
    caption: photo.caption,
    uploadedByBusiness,
  });
  const all = await Promise.all(photoRows.map(toPreview));
  return {
    state: "open",
    kind: row.kind,
    liveUrl: p.status === "approved" ? `/${found.destinationSlug}/${p.slug}` : null,
    expiresAt: row.expiresAt,
    autoPublish: row.autoPublish,
    place: {
      id: p.id,
      name: p.name,
      categorySlug: found.categorySlug,
      categoryName: found.categoryName,
      destinationName: found.destinationName,
      // "Buting" (the neighbourhood), else the legacy area text.
      area: found.neighbourhoodName ?? p.area,
      address: p.address,
      description: p.description,
      phone: p.phone,
      website: p.website,
      hours: p.hours,
      tip: p.tip,
      location: { lat: p.location.y, lng: p.location.x },
      labels,
      isHiddenGem: p.isHiddenGem,
    },
    photos: all.filter((x) => !x.uploadedByBusiness),
    uploads: all.filter((x) => x.uploadedByBusiness),
  };
}

/** The business opened the link (called from the page in the browser). Idempotent; ignores bad or closed links. */
export async function markOpened(token: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await findByToken(tx, token, true);
    if (!row || row.status !== "sent") return;
    if (effectiveStatus(row) === "expired") {
      await tx.update(businessInvites).set({ status: "expired" }).where(eq(businessInvites.id, row.id));
      return;
    }
    await tx.update(businessInvites).set({ status: "opened", openedAt: new Date() }).where(eq(businessInvites.id, row.id));
    await writeAudit(tx, { actor: system, action: "business_invite.open", entityType: "business_invite", entityId: row.id, before: { status: "sent" }, after: { status: "opened" } });
  });
}

export type RespondResult = {
  decision: Decision;
  /** The place went live as part of this answer. */
  published: boolean;
  /** Photos that are now public. */
  photosPublished: number;
  /** Staff will look at it (changes, a blocked publish, photos still processing...). */
  staffReview: boolean;
};

const AUDIT_ACTION: Record<Decision, string> = { approve: "business_invite.approve", changes: "business_invite.changes", decline: "business_invite.decline" };
const NEXT_STATUS: Record<Decision, InviteStatus> = { approve: "approved", changes: "changes_requested", decline: "declined" };

/** Requested values that differ from what the place has now. */
function diffChanges(place: typeof places.$inferSelect, changes: Partial<Record<ChangeField, string>>): BusinessRequestedChanges {
  const out: BusinessRequestedChanges = {};
  for (const field of CHANGE_FIELDS) {
    const next = changes[field];
    if (next === undefined) continue;
    if (next !== (place[field] ?? "")) out[field] = next;
  }
  return out;
}

/**
 * The business answers. Recorded first, in one transaction, as the proof of consent (who, role, contact,
 * when, which photos); then the consequences run as the invite's creator:
 * - approve: chosen photos get `business_consent` (and a credit when they had none) and are published; the
 *   others are not (an already public one goes back to pending). With auto-publish, a pending place is
 *   published. Anything that can't be done automatically becomes "attention" for staff.
 * - changes: a pending `edit` submission (origin "business") goes to Review; nothing is applied.
 * - decline: the place stays (or is taken) off the public site, and staff are told.
 * "Owner verified" follows the answer in the same transaction: approve by the owner or a manager sets it (pointing at this invite), decline
 * clears it; "changes" leaves it as it was.
 *
 * On a "published" link (the place is live already) decline is "Take it down": in the same transaction the place is hidden
 * (as the system, no staff needed), Owner verified is cleared and a "taken_down" to-do lands in Review; after the commit the
 * public pages refresh and the SEO job drops it from pages and the sitemap and pings IndexNow. Sending it again is a no-op
 * that returns the same answer.
 */
export async function respond(token: string, input: RespondInput, ctx: RequestContext = {}): Promise<RespondResult> {
  if (!isTokenShaped(token)) throw new InviteError("not_found", "This link isn't valid.");
  const parsed = respondSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors = fieldErrorsOf(parsed.error);
    throw new InviteError("invalid", Object.values(fieldErrors)[0] ?? "Check the form and try again.", fieldErrors);
  }
  const data = parsed.data;
  checkIp(ctx);
  if (!respondLimiter.allow(hashToken(token))) throw new InviteError("rate_limited", "Too many tries. Please wait a little and try again.");

  const recorded = await inOpenInvite(async (tx) => {
    const found = await findByToken(tx, token, true);
    // "Take it down" twice (a double tap, a retry after a lost response): already done, nothing more to do.
    if (found?.kind === "published" && found.status === "declined" && data.decision === "decline") return { repeat: true as const };
    const row = await assertOpen(tx, found);
    const takeDown = row.kind === "published" && data.decision === "decline";
    const [place] = await tx.select().from(places).where(eq(places.id, row.placeId));
    if (!place) throw new InviteError("not_found", "This link isn't valid.");

    // Photos added after the link was made become part of it once the business answers about them. One that arrived
    // while the page was open isn't in the answer, so it is left alone rather than counted as a no.
    const answeredLate = (await latePhotos(tx, row)).map((l) => l.photo.id).filter((id) => id in data.photos);
    if (answeredLate.length) await tx.insert(businessInvitePhotos).values(answeredLate.map((photoId) => ({ inviteId: row.id, photoId }))).onConflictDoNothing();
    const offered = await tx.select().from(businessInvitePhotos).where(and(eq(businessInvitePhotos.inviteId, row.id), eq(businessInvitePhotos.uploadedByBusiness, false)));
    const unknown = Object.keys(data.photos).filter((id) => !offered.some((o) => o.photoId === id));
    if (unknown.length) throw new InviteError("invalid", "Those photos aren't part of this preview.", { photos: "Those photos aren't part of this preview." });
    const approvedIds = data.decision === "decline" ? [] : offered.filter((o) => data.photos[o.photoId] === true).map((o) => o.photoId);
    const declinedIds = offered.map((o) => o.photoId).filter((id) => !approvedIds.includes(id));

    const requested = data.decision === "changes" ? diffChanges(place, data.changes) : {};
    if (data.decision === "changes" && !Object.keys(requested).length) {
      throw new InviteError("invalid", "Change at least one detail, or choose Approve.", { changes: "Change at least one detail, or choose Approve." });
    }

    let submissionId: string | null = null;
    if (data.decision === "changes") {
      const noteParts = [`From ${data.name} (${data.role.replace(/_/g, " ")}) via the business preview.`, data.note].filter(Boolean);
      const [sub] = await tx
        .insert(submissions)
        .values({ kind: "edit", origin: "business", placeId: place.id, payload: { changes: requested, note: noteParts.join(" ").slice(0, 1500), inviteId: row.id } })
        .returning({ id: submissions.id });
      submissionId = sub.id;
      await writeAudit(tx, { actor: system, action: "submission.create", entityType: "submission", entityId: sub.id, after: { kind: "edit", origin: "business", placeId: place.id, inviteId: row.id } });
    }

    const status = NEXT_STATUS[data.decision];
    await tx
      .update(businessInvites)
      .set({
        status,
        respondedAt: new Date(),
        responderName: data.name,
        responderRole: data.role,
        responderContact: data.contact,
        responseNote: data.note || null,
        requestedChanges: data.decision === "changes" ? requested : null,
        submissionId,
        // The Review to-do is part of the answer, so staff always see a take-down.
        ...(takeDown ? { attention: ["taken_down"] } : {}),
      })
      .where(eq(businessInvites.id, row.id));
    if (approvedIds.length) {
      await tx.update(businessInvitePhotos).set({ decision: "approved" }).where(and(eq(businessInvitePhotos.inviteId, row.id), inArray(businessInvitePhotos.photoId, approvedIds)));
    }
    if (declinedIds.length) {
      await tx.update(businessInvitePhotos).set({ decision: "declined" }).where(and(eq(businessInvitePhotos.inviteId, row.id), inArray(businessInvitePhotos.photoId, declinedIds)));
    }
    if (data.decision === "approve" && approvedIds.length) {
      await tx
        .insert(photoPermissions)
        .values(approvedIds.map((photoId) => ({ photoId, permission: "business_consent" as const, inviteId: row.id })))
        .onConflictDoUpdate({ target: photoPermissions.photoId, set: { permission: "business_consent", inviteId: row.id, grantedAt: new Date() } });
      // Credit the business where nobody is credited yet (the public page shows "Photo: <credit>").
      await tx.update(photos).set({ credit: place.name, updatedAt: new Date() }).where(and(inArray(photos.id, approvedIds), eq(photos.credit, "")));
    }
    let ownerVerifiedChanged = false;
    if (data.decision === "approve" && canOwnerVerify(data.role)) {
      await setOwnerVerified(tx, place.id, row.id, system);
      ownerVerifiedChanged = true;
    } else if (data.decision === "decline") {
      ownerVerifiedChanged = await clearOwnerVerified(tx, place.id, system, takeDown ? "business_take_down" : "business_declined");
    }
    const hidden = takeDown ? await hidePlaceForBusiness(tx, place.id, "The business asked us to take it down") : null;
    // Who answered is kept on the invite row; the audit records the decision, not the contact details.
    await writeAudit(tx, {
      actor: system,
      action: takeDown ? "business_invite.take_down" : AUDIT_ACTION[data.decision],
      entityType: "business_invite",
      entityId: row.id,
      before: { status: row.status },
      after: { status, kind: row.kind, responderRole: data.role, photosApproved: approvedIds, photosDeclined: declinedIds, requestedFields: Object.keys(requested), submissionId, placeHidden: hidden?.changed ?? false },
    });
    return { repeat: false as const, invite: row, place, approvedIds, declinedIds, ownerVerifiedChanged, takeDown, hidden };
  });
  if (recorded.repeat) return { decision: "decline", published: false, photosPublished: 0, staffReview: true };

  // Taken down: caches, the sitemap and the SEO job catch up. The place is already hidden; a failure here is logged, not
  // shown to the business (the nightly SEO run and the cache lifetime are the backstop).
  if (recorded.hidden?.changed) {
    try {
      await afterPlaceHidden(recorded.place.id, recorded.hidden.slugs);
    } catch (err) {
      console.error("[invites] refresh after take-down failed, invite:", recorded.invite.id, err instanceof Error ? err.name : "error");
    }
  }
  // The badge shows on the public page and cards.
  if (recorded.ownerVerifiedChanged && recorded.place.status === "approved") {
    try {
      const [d] = await db.select({ slug: destinations.slug }).from(destinations).where(eq(destinations.id, recorded.place.destinationId));
      revalidatePublicData(d ? [d.slug] : []);
    } catch (err) {
      console.error("[invites] revalidate failed, invite:", recorded.invite.id, err instanceof Error ? err.name : "error");
    }
  }

  // Owner verified and photo permissions feed the SEO score and which photos SEO pages may use.
  if (!recorded.hidden?.changed && (recorded.ownerVerifiedChanged || recorded.approvedIds.length)) await enqueueSeoRefresh({ placeIds: [recorded.place.id] });

  // Consequences, as the staff member who asked. Each failure becomes a to-do for staff instead of an error for the business:
  // the answer above is already recorded, so nothing here may throw. Unexpected errors (storage, database timeouts) are
  // logged without personal data and surface as "followup_failed".
  const { invite, place, approvedIds, declinedIds } = recorded;
  const attention = new Set<AttentionReason>();
  const unexpected = (step: string, err: unknown) => {
    console.error("[invites] follow-up failed:", step, "invite:", invite.id, err instanceof Error ? err.name : "error");
    attention.add("followup_failed");
  };
  let actor: StaffActor | null = null;
  try {
    actor = await loadActor(invite.createdById);
  } catch (err) {
    unexpected("load_actor", err);
  }
  let published = false;
  let photosPublished = 0;

  if (data.decision === "approve") {
    const touched = [...approvedIds, ...declinedIds];
    let current: { id: string; status: (typeof photos.$inferSelect)["status"] }[] = [];
    try {
      current = touched.length ? await db.select({ id: photos.id, status: photos.status }).from(photos).where(inArray(photos.id, touched)) : [];
    } catch (err) {
      unexpected("load_photos", err);
    }
    for (const id of approvedIds) {
      const before = current.find((c) => c.id === id);
      if (before?.status === "approved") continue;
      if (!actor) {
        attention.add("photos_need_approval");
        continue;
      }
      try {
        await setPhotoStatus(id, "approved", actor);
        photosPublished++;
      } catch (err) {
        if (err instanceof PhotoIntakeError && err.code === "not_processed") attention.add("photos_not_ready");
        else if (err instanceof PhotoIntakeError && err.code === "forbidden") attention.add("photos_need_approval");
        else unexpected("publish_photo", err);
      }
    }
    for (const id of declinedIds) {
      if (current.find((c) => c.id === id)?.status !== "approved") continue;
      try {
        if (!actor) throw new PhotoIntakeError("forbidden", "no actor");
        await setPhotoStatus(id, "pending", actor);
      } catch (err) {
        if (!(err instanceof PhotoIntakeError)) console.error("[invites] unpublish failed, invite:", invite.id, err instanceof Error ? err.name : "error");
        attention.add("photo_unpublish_failed");
      }
    }
    if (invite.autoPublish && place.status === "pending") {
      try {
        if (!actor) throw new PlacePermissionError("place.approve", place.destinationId);
        await approvePlace(place.id, actor);
        published = true;
      } catch (err) {
        if (err instanceof PlacePermissionError || err instanceof InvalidPlaceStateError || err instanceof PlaceNotFoundError) attention.add("publish_blocked");
        else {
          unexpected("publish_place", err);
          attention.add("publish_blocked");
        }
      }
    } else if (invite.autoPublish && place.status !== "approved") {
      attention.add("publish_blocked");
    } else if (!invite.autoPublish && place.status !== "approved") {
      attention.add("ready_to_publish");
    }
  }

  if (recorded.takeDown) {
    attention.add("taken_down");
  } else if (data.decision === "decline") {
    attention.add("declined");
    if (place.status === "approved") {
      try {
        if (!actor) throw new PlacePermissionError("place.approve", place.destinationId);
        await hidePlace(place.id, actor, "The business asked not to be listed");
      } catch (err) {
        if (!(err instanceof PlacePermissionError || err instanceof InvalidPlaceStateError || err instanceof PlaceNotFoundError)) {
          console.error("[invites] hide failed, invite:", invite.id, err instanceof Error ? err.name : "error");
        }
        attention.add("hide_failed");
      }
    }
  }

  if (attention.size) await db.update(businessInvites).set({ attention: [...attention] }).where(eq(businessInvites.id, invite.id));
  return { decision: data.decision, published, photosPublished, staffReview: attention.size > 0 || data.decision === "changes" };
}

/**
 * Step 1 of a photo upload from the preview page. The place comes from the invite, never from the request;
 * `guestId` is the browser's guest session (the same pipeline as visitor uploads). The photo lands pending,
 * credited to the business, with `business_consent` permission.
 */
export async function requestBusinessPhotoUpload(token: string, input: Omit<PhotoUploadRequest, "placeId" | "credit" | "sourceUrl" | "source" | "checklistConfirmed">, guestId: string, ctx: RequestContext = {}) {
  checkIp(ctx);
  const row = await inOpenInvite(async (tx) => assertOpen(tx, await findByToken(tx, token)));
  if (!uploadLimiter.allow(row.tokenHash)) throw new InviteError("rate_limited", "That's a lot of photos for one day. Please try again tomorrow.");
  const found = await placeOf(row.placeId);
  if (!found) throw new InviteError("not_found", "This link isn't valid.");
  const result = await requestGuestPhotoUpload({ placeId: row.placeId, contentType: input.contentType, sizeBytes: input.sizeBytes, caption: input.caption, rightsConfirmed: input.rightsConfirmed }, guestId);
  // The photo row exists now. Credit, link and consent are written together while the invite is locked and
  // re-checked as open; if that fails (answered or revoked in between, a database error) the photo is removed,
  // so a business upload is never left pending without its link and consent.
  try {
    await inOpenInvite(async (tx) => {
      await assertOpen(tx, await findByToken(tx, token, true));
      // Sent by the business itself: "Owner sent it", credited to the place.
      await tx.update(photos).set({ credit: found.place.name, source: "owner_sent" }).where(eq(photos.id, result.photoId));
      await tx.insert(businessInvitePhotos).values({ inviteId: row.id, photoId: result.photoId, decision: "approved", uploadedByBusiness: true });
      await tx.insert(photoPermissions).values({ photoId: result.photoId, permission: "business_consent", inviteId: row.id });
      await writeAudit(tx, { actor: { type: "guest", id: guestId }, action: "business_invite.upload", entityType: "business_invite", entityId: row.id, after: { photoId: result.photoId } });
    });
  } catch (err) {
    await db
      .delete(photos)
      .where(eq(photos.id, result.photoId))
      .catch((cleanupErr: unknown) => console.error("[invites] couldn't remove an unlinked upload, photo:", result.photoId, cleanupErr instanceof Error ? cleanupErr.name : "error"));
    throw err;
  }
  return result;
}

/** Step 2: the browser finished its PUT. Only photos uploaded with this link, by this browser, can be confirmed. */
export async function confirmBusinessPhotoUpload(token: string, photoId: string, guestId: string): Promise<void> {
  if (!z.uuid().safeParse(photoId).success) throw new PhotoIntakeError("photo_not_found", "Photo not found.");
  const row = await inOpenInvite(async (tx) => assertOpen(tx, await findByToken(tx, token)));
  const [link] = await db
    .select({ photoId: businessInvitePhotos.photoId })
    .from(businessInvitePhotos)
    .where(and(eq(businessInvitePhotos.inviteId, row.id), eq(businessInvitePhotos.photoId, photoId), eq(businessInvitePhotos.uploadedByBusiness, true)))
    .limit(1);
  if (!link) throw new PhotoIntakeError("photo_not_found", "Photo not found.");
  await confirmPhotoUploaded(photoId, { guestId });
}

// ---------------------------------------------------------------- staff: Review integration and place page

/** Normalised Facebook / Instagram identifiers of a place, for the quick-open buttons. */
export async function socialIdentifiers(placeId: string): Promise<{ facebook: string | null; instagram: string | null }> {
  const rows = await db
    .select({ kind: placeIdentifiers.kind, value: placeIdentifiers.valueNormalized })
    .from(placeIdentifiers)
    .where(and(eq(placeIdentifiers.placeId, placeId), inArray(placeIdentifiers.kind, ["facebook_url", "instagram_handle"])));
  return {
    facebook: rows.find((r) => r.kind === "facebook_url")?.value ?? null,
    instagram: rows.find((r) => r.kind === "instagram_handle")?.value ?? null,
  };
}

/** Audit rows of a set of invites (for the place page timeline). */
export async function inviteHistory(inviteIds: string[]) {
  if (!inviteIds.length) return [];
  return db
    .select({ id: auditLog.id, entityId: auditLog.entityId, action: auditLog.action, actorType: auditLog.actorType, actorName: user.name, createdAt: auditLog.createdAt })
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(and(eq(auditLog.entityType, "business_invite"), inArray(auditLog.entityId, inviteIds)))
    .orderBy(asc(auditLog.createdAt));
}
