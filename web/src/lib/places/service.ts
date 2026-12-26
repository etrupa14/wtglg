import "server-only";
import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { destinations, photos, placeIdentifiers, placeTags, planItems, places, slugRedirects } from "@/db/schema";
import { writeAudit, type AuditEntry } from "../audit";
import { revalidatePublicData } from "../data";
import {
  dedupeIdentifiers,
  identifiersFromFields,
  normalizeAddress,
  normalizeName,
  slugify,
  uniqueSlug,
  type Identifier,
  type IdentifierFields,
} from "../identity";
import { resolvePlaceNeighbourhood } from "../neighbourhoods/service";
import { can, canEditPlace, type Action, type StaffActor } from "../permissions";
import { enqueueSeoRefresh } from "../seo/queue";
import { citySlugTaken } from "../slugs";
import { db, type CreateActor, type Executor, type Tx } from "./db";
import { DuplicateIdentifierError, InvalidPlaceStateError, PlaceNotFoundError, PlacePermissionError, PlaceValidationError } from "./errors";
import { clearOwnerVerified } from "./owner-verified";
import { mergeableTags, placeTagSlugs, resolvePlaceTags, setPlaceTags, sortedSlugs } from "./tags";

export type PlaceRow = typeof places.$inferSelect;

// ---------------------------------------------------------------- input

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).nullish().transform((v) => (v ? v : null));

// Field rules without defaults: a partial update must never reset fields it doesn't mention.
const placeFields = {
  categoryId: z.uuid(),
  name: text(120).min(1, "Name is required"),
  description: text(2000),
  area: text(120),
  /** The neighbourhood (same city). null clears it. When absent, `area` text is matched to one by name or alias. */
  neighbourhoodId: z.uuid().nullable(),
  address: text(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  phone: optionalText(40),
  website: optionalText(300),
  hours: optionalText(200),
  tip: optionalText(300),
  isHiddenGem: z.boolean(),
  isCommunityPick: z.boolean(),
};

// Defaults apply only when creating a place.
const createSchema = z.object({
  destinationId: z.uuid(),
  ...placeFields,
  description: placeFields.description.default(""),
  area: placeFields.area.default(""),
  neighbourhoodId: placeFields.neighbourhoodId.optional(),
  address: placeFields.address.default(""),
  isHiddenGem: placeFields.isHiddenGem.default(false),
  isCommunityPick: placeFields.isCommunityPick.default(false),
});
const patchSchema = z.object(placeFields).partial().strict();
/** Tag slugs as sent by a form or script; whether each one exists and applies is checked by resolvePlaceTags. */
const tagSlugsSchema = z.array(z.string().trim().min(1).max(60)).max(30).optional();

export type CreatePlaceInput = z.input<typeof createSchema> & {
  /** Extra identity signals (Facebook page, Instagram, Google place id, ...). Phone and website are derived from their fields. */
  identifierFields?: IdentifierFields;
  identifiers?: Identifier[];
  /** Tag slugs (e.g. "parking"): active and applying to the category, at most one per pick-one group. */
  tagSlugs?: string[];
  /** "Author verified": the acting staff member has been there and checked the details. Needs place.approve. */
  authorVerified?: boolean;
};
export type UpdatePlacePatch = z.input<typeof patchSchema> & {
  /**
   * Replaces the place's tags when given (an empty array clears them); left alone when undefined, except that a
   * category change drops the tags that don't apply to the new category.
   */
  tagSlugs?: string[];
  /**
   * true stamps verified_at/verified_by (the acting staff member) unless already verified (the first date is kept);
   * false clears both; undefined leaves them. A change needs place.approve.
   */
  authorVerified?: boolean;
  /**
   * false removes "Owner verified" (needs place.approve; audited as place.owner_unverify). Only the business can set it,
   * by approving its preview link, so true is refused.
   */
  ownerVerified?: false;
};

function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new PlaceValidationError(result.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "));
  return result.data;
}

// ---------------------------------------------------------------- helpers

const point = (lat: number, lng: number) => ({ x: lng, y: lat });
const snapshot = (p: PlaceRow) => ({
  id: p.id, slug: p.slug, name: p.name, status: p.status, destinationId: p.destinationId, categoryId: p.categoryId,
  description: p.description, area: p.area, neighbourhoodId: p.neighbourhoodId, address: p.address, lat: p.location.y, lng: p.location.x,
  phone: p.phone, website: p.website, hours: p.hours, tip: p.tip, isHiddenGem: p.isHiddenGem, isCommunityPick: p.isCommunityPick,
  mergedIntoId: p.mergedIntoId, publishedAt: p.publishedAt?.toISOString() ?? null,
  verifiedAt: p.verifiedAt?.toISOString() ?? null, verifiedById: p.verifiedById,
  ownerVerifiedAt: p.ownerVerifiedAt?.toISOString() ?? null,
});

/** Permission check done inside the service, so no caller can skip it. `destinationId` is that of the place touched. */
function authorize(staff: StaffActor, action: Action, destinationId: string) {
  if (!can(staff, action, { destinationId })) throw new PlacePermissionError(action, destinationId);
}

const staffAudit = (staff: StaffActor) => ({ type: "staff" as const, id: staff.id });

async function lockPlace(tx: Tx, id: string): Promise<PlaceRow> {
  const [row] = await tx.select().from(places).where(eq(places.id, id)).for("update");
  if (!row) throw new PlaceNotFoundError(id);
  return row;
}

async function destinationSlugs(executor: Executor, ids: string[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await executor.select({ slug: destinations.slug }).from(destinations).where(inArray(destinations.id, ids));
  return rows.map((r) => r.slug);
}

/** Identifiers derived from the phone and website fields of a place. */
function derivedIdentifiers(phone: string | null | undefined, website: string | null | undefined): Identifier[] {
  return identifiersFromFields({ phone, website });
}

/** Throws a DuplicateIdentifierError naming the place that already owns any of `identifiers`. */
async function assertIdentifiersFree(tx: Tx, identifiers: Identifier[], ownPlaceId?: string) {
  if (!identifiers.length) return;
  const rows = await tx
    .select({
      kind: placeIdentifiers.kind,
      valueNormalized: placeIdentifiers.valueNormalized,
      id: places.id,
      name: places.name,
      slug: places.slug,
      destinationId: places.destinationId,
      mergedIntoId: places.mergedIntoId,
    })
    .from(placeIdentifiers)
    .innerJoin(places, eq(places.id, placeIdentifiers.placeId))
    .where(
      and(
        or(...identifiers.map((i) => and(eq(placeIdentifiers.kind, i.kind), eq(placeIdentifiers.valueNormalized, i.valueNormalized)))),
        ownPlaceId ? ne(placeIdentifiers.placeId, ownPlaceId) : undefined,
      ),
    )
    .limit(1);
  const hit = rows[0];
  if (!hit) return;
  // A merged place keeps its identifiers only if they could not move; point at the survivor.
  const survivor = hit.mergedIntoId ? (await tx.select().from(places).where(eq(places.id, hit.mergedIntoId)))[0] : undefined;
  const owner = survivor ?? hit;
  throw new DuplicateIdentifierError(
    { kind: hit.kind, valueNormalized: hit.valueNormalized },
    { id: owner.id, name: owner.name, slug: owner.slug, destinationId: owner.destinationId },
  );
}

/** A slug is taken by a topic, another place, a redirect that points at another place, or a neighbourhood (see lib/slugs). */
async function slugFor(tx: Tx, destinationId: string, destinationSlug: string, name: string, ownPlaceId?: string): Promise<string> {
  const base = slugify(name, destinationSlug);
  return uniqueSlug(base, (slug) => citySlugTaken(tx, destinationId, slug, { placeId: ownPlaceId }));
}

// ---------------------------------------------------------------- create

/**
 * Creates a place (pending unless a staff actor passes `approve: true`), with its identifiers and an
 * audit entry, atomically. Rejects when an identifier already belongs to another place; call
 * `findMatches` first to show the fuzzy candidates.
 */
export async function createPlace(input: CreatePlaceInput, actor: CreateActor): Promise<PlaceRow> {
  const { identifierFields, identifiers: extra, tagSlugs: rawTags, authorVerified, ...rest } = input;
  const data = parse(createSchema, rest);
  const tagSlugs = parse(tagSlugsSchema, rawTags) ?? [];
  if (actor.type !== "staff" && (actor as { approve?: boolean }).approve) throw new PlaceValidationError("Only staff can approve a place on creation");
  if (actor.type !== "staff" && authorVerified) throw new PlaceValidationError("Only staff can mark a place as author verified");
  const approve = actor.type === "staff" && Boolean(actor.approve);
  if (actor.type === "staff") {
    authorize(actor.staff, "place.contribute", data.destinationId);
    if (approve || authorVerified) authorize(actor.staff, "place.approve", data.destinationId);
  }
  const auditActor = actor.type === "staff" ? staffAudit(actor.staff) : actor;

  const identifiers = dedupeIdentifiers([
    ...(extra ?? []),
    ...identifiersFromFields(identifierFields ?? {}),
    ...derivedIdentifiers(data.phone, data.website),
  ]);

  const { place, slugs } = await db.transaction(async (tx) => {
    const [destination] = await tx.select().from(destinations).where(eq(destinations.id, data.destinationId));
    if (!destination) throw new PlaceValidationError(`Destination ${data.destinationId} does not exist`);

    await assertIdentifiersFree(tx, identifiers);
    const hood = await resolvePlaceNeighbourhood(tx, destination.id, { neighbourhoodId: data.neighbourhoodId, area: data.area });
    const tagRows = await resolvePlaceTags(tx, { wanted: tagSlugs, categoryId: data.categoryId, current: [] });
    const slug = await slugFor(tx, destination.id, destination.slug, data.name);

    const [created] = await tx
      .insert(places)
      .values({
        slug,
        destinationId: data.destinationId,
        categoryId: data.categoryId,
        name: data.name,
        nameNormalized: normalizeName(data.name),
        description: data.description,
        area: hood.area ?? data.area,
        neighbourhoodId: hood.neighbourhoodId ?? null,
        address: data.address,
        addressNormalized: normalizeAddress(data.address),
        location: point(data.lat, data.lng),
        phone: data.phone,
        website: data.website,
        hours: data.hours,
        tip: data.tip,
        isHiddenGem: data.isHiddenGem,
        isCommunityPick: data.isCommunityPick,
        ...(authorVerified && actor.type === "staff" ? { verifiedAt: new Date(), verifiedById: actor.staff.id } : {}),
        status: approve ? "approved" : "pending",
        publishedAt: approve ? new Date() : null,
        createdById: actor.type === "staff" ? actor.staff.id : null,
      })
      .returning();
    if (identifiers.length) await tx.insert(placeIdentifiers).values(identifiers.map((i) => ({ placeId: created.id, ...i })));
    await setPlaceTags(tx, created.id, tagRows.map((t) => t.id));
    await writeAudit(tx, {
      actor: auditActor, action: "place.create", entityType: "place", entityId: created.id,
      after: { ...snapshot(created), identifiers, tags: sortedSlugs(tagRows.map((t) => t.slug)) },
    });
    return { place: created, slugs: [destination.slug] };
  });

  if (approve) revalidatePublicData(slugs);
  // Drafts get a score too (staff fix them before publishing); pages only count approved places.
  await enqueueSeoRefresh({ placeIds: [place.id] });
  return place;
}

// ---------------------------------------------------------------- update

/**
 * Edits a place. Renaming regenerates the slug; if the place was already published the old slug keeps
 * working through a redirect. Changing phone or website keeps the derived identifiers in step.
 */
export async function updatePlace(id: string, patch: UpdatePlacePatch, staff: StaffActor): Promise<PlaceRow> {
  const { tagSlugs: rawTags, authorVerified, ownerVerified, ...fields } = patch;
  const data = parse(patchSchema, fields);
  if (authorVerified !== undefined && typeof authorVerified !== "boolean") throw new PlaceValidationError("authorVerified must be true or false");
  if (ownerVerified !== undefined && ownerVerified !== false) throw new PlaceValidationError("Only the business can mark a place as owner verified");
  const tagSlugs = parse(tagSlugsSchema, rawTags);

  const { place, slugs, visible } = await db.transaction(async (tx) => {
    const before = await lockPlace(tx, id);
    // Checked on the locked row, so a collaborator can't save over a place that was published a moment ago.
    if (!canEditPlace(staff, before)) throw new PlacePermissionError("place.edit", before.destinationId);
    if (before.status === "merged") throw new InvalidPlaceStateError(`Place ${id} was merged into ${before.mergedIntoId}; edit the survivor`);
    const [destination] = await tx.select().from(destinations).where(eq(destinations.id, before.destinationId));

    const set: Partial<typeof places.$inferInsert> = {};
    if (data.categoryId !== undefined) set.categoryId = data.categoryId;
    for (const key of ["description", "phone", "website", "hours", "tip", "isHiddenGem", "isCommunityPick"] as const) {
      if (data[key] !== undefined) Object.assign(set, { [key]: data[key] });
    }
    // Neighbourhood: an explicit pick wins; free area text is matched by name or alias (and cleared once matched).
    if (data.neighbourhoodId !== undefined || data.area !== undefined) {
      const hood = await resolvePlaceNeighbourhood(tx, before.destinationId, { neighbourhoodId: data.neighbourhoodId, area: data.area });
      if (hood.neighbourhoodId !== undefined && hood.neighbourhoodId !== before.neighbourhoodId) set.neighbourhoodId = hood.neighbourhoodId;
      if (hood.area !== undefined && hood.area !== before.area) set.area = hood.area;
    }
    if (data.address !== undefined) Object.assign(set, { address: data.address, addressNormalized: normalizeAddress(data.address) });
    // Author verified: only a real change counts (re-saving "on" keeps the first date), and it needs place.approve.
    if (authorVerified !== undefined && authorVerified !== Boolean(before.verifiedAt)) {
      authorize(staff, "place.approve", before.destinationId);
      Object.assign(set, authorVerified ? { verifiedAt: new Date(), verifiedById: staff.id } : { verifiedAt: null, verifiedById: null });
    }
    // Owner verified: staff can only take it away, with place.approve. A real change only (already off = nothing to do).
    let ownerCleared = false;
    if (ownerVerified === false && before.ownerVerifiedAt) {
      authorize(staff, "place.approve", before.destinationId);
      ownerCleared = await clearOwnerVerified(tx, id, staffAudit(staff), "staff");
    }
    if ((data.lat === undefined) !== (data.lng === undefined)) throw new PlaceValidationError("lat and lng must be changed together");
    if (data.lat !== undefined && data.lng !== undefined) set.location = point(data.lat, data.lng);

    if (data.name !== undefined && data.name !== before.name) {
      Object.assign(set, { name: data.name, nameNormalized: normalizeName(data.name) });
      const slug = await slugFor(tx, before.destinationId, destination.slug, data.name, id);
      if (slug !== before.slug) {
        set.slug = slug;
        if (before.publishedAt) {
          // The old URL has been public: keep it working.
          await tx.insert(slugRedirects).values({ destinationId: before.destinationId, oldSlug: before.slug, placeId: id }).onConflictDoUpdate({
            target: [slugRedirects.destinationId, slugRedirects.oldSlug],
            set: { placeId: id },
          });
        }
        // Renaming back to an earlier slug: it is a real slug again, not a redirect.
        await tx.delete(slugRedirects).where(and(eq(slugRedirects.destinationId, before.destinationId), eq(slugRedirects.oldSlug, slug), eq(slugRedirects.placeId, id)));
      }
    }

    // Tags: replace when the caller sent them, or drop the ones a new category doesn't allow; save only if they differ.
    const tagsBefore = sortedSlugs(await placeTagSlugs(tx, id));
    let tagsAfter = tagsBefore;
    const categoryChanged = data.categoryId !== undefined && data.categoryId !== before.categoryId;
    if (tagSlugs !== undefined || categoryChanged) {
      const tagRows = await resolvePlaceTags(tx, { wanted: tagSlugs, categoryId: data.categoryId ?? before.categoryId, current: tagsBefore });
      const next = sortedSlugs(tagRows.map((t) => t.slug));
      if (JSON.stringify(next) !== JSON.stringify(tagsBefore)) {
        await setPlaceTags(tx, id, tagRows.map((t) => t.id));
        tagsAfter = next;
      }
    }
    const tagsChanged = tagsAfter !== tagsBefore;

    if (!Object.keys(set).length && !tagsChanged) {
      if (!ownerCleared) return { place: before, slugs: [], visible: false };
      const [cleared] = await tx.select().from(places).where(eq(places.id, id));
      return { place: cleared, slugs: [destination.slug], visible: before.status === "approved" };
    }
    // A tags-only edit still marks the place as updated.
    if (!Object.keys(set).length) set.updatedAt = new Date();

    // Keep identifiers derived from phone/website in step with the fields.
    const next = { phone: "phone" in set ? set.phone : before.phone, website: "website" in set ? set.website : before.website };
    const oldDerived = derivedIdentifiers(before.phone, before.website);
    const newDerived = derivedIdentifiers(next.phone, next.website);
    const removed = oldDerived.filter((o) => !newDerived.some((n) => n.kind === o.kind && n.valueNormalized === o.valueNormalized));
    const added = newDerived.filter((n) => !oldDerived.some((o) => o.kind === n.kind && o.valueNormalized === n.valueNormalized));
    await assertIdentifiersFree(tx, added, id);
    for (const r of removed) {
      await tx.delete(placeIdentifiers).where(and(eq(placeIdentifiers.placeId, id), eq(placeIdentifiers.kind, r.kind), eq(placeIdentifiers.valueNormalized, r.valueNormalized)));
    }
    if (added.length) await tx.insert(placeIdentifiers).values(added.map((i) => ({ placeId: id, ...i }))).onConflictDoNothing();

    const [after] = await tx.update(places).set(set).where(eq(places.id, id)).returning();
    const b = { ...snapshot(before), tags: tagsBefore };
    const a = { ...snapshot(after), tags: tagsAfter };
    const keys = (Object.keys(a) as (keyof typeof a)[]).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    await writeAudit(tx, {
      actor: staffAudit(staff), action: "place.update", entityType: "place", entityId: id,
      before: Object.fromEntries(keys.map((k) => [k, b[k]])),
      after: Object.fromEntries(keys.map((k) => [k, a[k]])),
    });
    return { place: after, slugs: [destination.slug], visible: before.status === "approved" };
  });

  if (visible) revalidatePublicData(slugs);
  if (slugs.length) await enqueueSeoRefresh({ placeIds: [place.id] });
  return place;
}

// ---------------------------------------------------------------- moderation

/**
 * Publishes a pending or hidden place. Idempotent: approving an approved place changes nothing.
 * A rejected place stays rejected until it is re-opened explicitly; a merged one never comes back.
 */
export async function approvePlace(id: string, staff: StaffActor): Promise<PlaceRow> {
  const { place, slugs, changed } = await db.transaction(async (tx) => {
    const before = await lockPlace(tx, id);
    authorize(staff, "place.approve", before.destinationId);
    if (before.status === "approved") return { place: before, slugs: [], changed: false };
    if (before.status === "merged") throw new InvalidPlaceStateError(`Place ${id} was merged and cannot be approved`);
    if (before.status === "rejected") throw new InvalidPlaceStateError(`Place ${id} was rejected; re-open it before approving`);
    const [after] = await tx.update(places).set({ status: "approved", publishedAt: before.publishedAt ?? new Date() }).where(eq(places.id, id)).returning();
    await writeAudit(tx, { actor: staffAudit(staff), action: "place.approve", entityType: "place", entityId: id, before: { status: before.status }, after: { status: "approved" } });
    return { place: after, slugs: await destinationSlugs(tx, [after.destinationId]), changed: true };
  });
  if (changed) {
    revalidatePublicData(slugs);
    await enqueueSeoRefresh({ placeIds: [place.id] });
  }
  return place;
}

/** Declines a pending place. Idempotent. Published places are hidden/edited, not rejected. */
export async function rejectPlace(id: string, staff: StaffActor, reason?: string): Promise<PlaceRow> {
  return db.transaction(async (tx) => {
    const before = await lockPlace(tx, id);
    authorize(staff, "place.approve", before.destinationId);
    if (before.status === "rejected") return before;
    if (before.status !== "pending") throw new InvalidPlaceStateError(`Only pending places can be rejected; place ${id} is ${before.status}`);
    const [after] = await tx.update(places).set({ status: "rejected" }).where(eq(places.id, id)).returning();
    await writeAudit(tx, { actor: staffAudit(staff), action: "place.reject", entityType: "place", entityId: id, before: { status: "pending" }, after: { status: "rejected", reason: reason ?? null } });
    return after;
  });
}

/** Takes an approved place off the public site (it keeps its URL, photos and plan items). Idempotent. */
export async function hidePlace(id: string, staff: StaffActor, reason?: string): Promise<PlaceRow> {
  const { place, slugs, changed } = await db.transaction(async (tx) => {
    const before = await lockPlace(tx, id);
    authorize(staff, "place.approve", before.destinationId);
    if (before.status === "hidden") return { place: before, slugs: [], changed: false };
    if (before.status !== "approved") throw new InvalidPlaceStateError(`Only approved places can be hidden; place ${id} is ${before.status}`);
    return hideLocked(tx, before, staffAudit(staff), reason ?? null);
  });
  if (changed) await afterPlaceHidden(place.id, slugs);
  return place;
}

async function hideLocked(tx: Tx, before: PlaceRow, actor: AuditEntry["actor"], reason: string | null) {
  const [after] = await tx.update(places).set({ status: "hidden" }).where(eq(places.id, before.id)).returning();
  await writeAudit(tx, { actor, action: "place.hide", entityType: "place", entityId: before.id, before: { status: "approved" }, after: { status: "hidden", reason } });
  return { place: after, slugs: await destinationSlugs(tx, [after.destinationId]), changed: true };
}

/**
 * The business asked us to take its live page down (the "Take it down" answer on an "Already published" link,
 * lib/invites). Hidden at once, inside the caller's transaction and without a staff permission check: the business's
 * answer is the authority, and the audit records the system as the actor. Only an approved place changes; any other
 * status (already hidden, pending...) is left as it is. After the commit the caller must run `afterPlaceHidden` with
 * the returned slugs when `changed` is true, so caches, the sitemap and the SEO job catch up.
 */
export async function hidePlaceForBusiness(tx: Tx, id: string, reason: string): Promise<{ place: PlaceRow; slugs: string[]; changed: boolean }> {
  const before = await lockPlace(tx, id);
  if (before.status !== "approved") return { place: before, slugs: [], changed: false };
  return hideLocked(tx, before, { type: "system" }, reason);
}

/** After a place was hidden: public caches and pages refresh, and the SEO job drops it from pages, the sitemap and pings IndexNow. */
export async function afterPlaceHidden(placeId: string, slugs: string[]): Promise<void> {
  revalidatePublicData(slugs);
  await enqueueSeoRefresh({ placeIds: [placeId] });
}

/** Puts a hidden place back on the public site. Idempotent for approved places. */
export async function unhidePlace(id: string, staff: StaffActor): Promise<PlaceRow> {
  const { place, slugs, changed } = await db.transaction(async (tx) => {
    const before = await lockPlace(tx, id);
    authorize(staff, "place.approve", before.destinationId);
    if (before.status === "approved") return { place: before, slugs: [], changed: false };
    if (before.status !== "hidden") throw new InvalidPlaceStateError(`Only hidden places can be unhidden; place ${id} is ${before.status}`);
    const [after] = await tx.update(places).set({ status: "approved", publishedAt: before.publishedAt ?? new Date() }).where(eq(places.id, id)).returning();
    await writeAudit(tx, { actor: staffAudit(staff), action: "place.unhide", entityType: "place", entityId: id, before: { status: "hidden" }, after: { status: "approved" } });
    return { place: after, slugs: await destinationSlugs(tx, [after.destinationId]), changed: true };
  });
  if (changed) {
    revalidatePublicData(slugs);
    await enqueueSeoRefresh({ placeIds: [place.id] });
  }
  return place;
}

/** Moves a rejected place back to pending so it can be reviewed again. Idempotent for pending places. */
export async function reopenPlace(id: string, staff: StaffActor): Promise<PlaceRow> {
  return db.transaction(async (tx) => {
    const before = await lockPlace(tx, id);
    authorize(staff, "place.approve", before.destinationId);
    if (before.status === "pending") return before;
    if (before.status !== "rejected") throw new InvalidPlaceStateError(`Only rejected places can be re-opened; place ${id} is ${before.status}`);
    const [after] = await tx.update(places).set({ status: "pending" }).where(eq(places.id, id)).returning();
    await writeAudit(tx, { actor: staffAudit(staff), action: "place.reopen", entityType: "place", entityId: id, before: { status: "rejected" }, after: { status: "pending" } });
    return after;
  });
}

// ---------------------------------------------------------------- merge

/**
 * Folds a duplicate (`sourceId`) into the surviving place (`targetId`): photos, identifiers and plan items
 * move over, the source URL redirects to the target and the source becomes `merged`.
 */
export async function mergePlaces(sourceId: string, targetId: string, staff: StaffActor): Promise<PlaceRow> {
  if (sourceId === targetId) throw new InvalidPlaceStateError("A place cannot be merged into itself");

  const { target, slugs } = await db.transaction(async (tx) => {
    // Lock in a fixed order so two opposite merges cannot deadlock.
    const [first, second] = [sourceId, targetId].sort();
    const locked = new Map<string, PlaceRow>();
    for (const id of [first, second]) locked.set(id, await lockPlace(tx, id));
    const source = locked.get(sourceId)!;
    const target = locked.get(targetId)!;
    authorize(staff, "place.approve", source.destinationId);
    authorize(staff, "place.approve", target.destinationId);
    if (source.status === "merged") throw new InvalidPlaceStateError(`Place ${sourceId} is already merged`);
    if (target.status === "merged" || target.status === "rejected") throw new InvalidPlaceStateError(`Cannot merge into a ${target.status} place`);
    // Never send visitors from a live URL to a page that is not public.
    if (source.status === "approved" && target.status !== "approved") {
      throw new InvalidPlaceStateError(`Cannot merge published place ${sourceId} into ${targetId}: it is ${target.status}, approve it first`);
    }

    // Photos: the target keeps its cover (and its ordering) when it has one.
    const [{ coverCount, maxSort }] = await tx
      .select({ coverCount: sql<number>`count(*) filter (where ${photos.isCover})::int`, maxSort: sql<number>`coalesce(max(${photos.sortOrder}), -1)::int` })
      .from(photos)
      .where(eq(photos.placeId, targetId));
    const movedPhotos = await tx
      .update(photos)
      .set({ placeId: targetId, sortOrder: sql`${photos.sortOrder} + ${maxSort + 1}`, ...(coverCount > 0 ? { isCover: false } : {}) })
      .where(eq(photos.placeId, sourceId))
      .returning({ id: photos.id });

    // Identifiers are globally unique per (kind, value), so none of the source's can collide with the
    // target's: they all move.
    const movedIdentifiers = await tx.update(placeIdentifiers).set({ placeId: targetId }).where(eq(placeIdentifiers.placeId, sourceId)).returning({ id: placeIdentifiers.id });

    // Plan items: drop the source's where the plan already has the target (primary key is plan+place).
    await tx.delete(planItems).where(
      and(
        eq(planItems.placeId, sourceId),
        inArray(planItems.planId, tx.select({ id: planItems.planId }).from(planItems).where(eq(planItems.placeId, targetId))),
      ),
    );
    const movedPlanItems = await tx.update(planItems).set({ placeId: targetId }).where(eq(planItems.placeId, sourceId)).returning({ planId: planItems.planId });

    // Tags: the survivor gains the duplicate's, where they apply to its category (and a pick-one group is still free).
    const gained = await mergeableTags(tx, { source: await placeTagSlugs(tx, sourceId), target: await placeTagSlugs(tx, targetId), categoryId: target.categoryId });
    if (gained.length) await tx.insert(placeTags).values(gained.map((tagId) => ({ placeId: targetId, tagId }))).onConflictDoNothing();

    // URLs: the source slug (and any older redirects to it) now lead to the target.
    await tx.update(slugRedirects).set({ placeId: targetId }).where(eq(slugRedirects.placeId, sourceId));
    await tx
      .insert(slugRedirects)
      .values({ destinationId: source.destinationId, oldSlug: source.slug, placeId: targetId })
      .onConflictDoUpdate({ target: [slugRedirects.destinationId, slugRedirects.oldSlug], set: { placeId: targetId } });

    // Earlier merges into the source now point at the survivor.
    await tx.update(places).set({ mergedIntoId: targetId }).where(eq(places.mergedIntoId, sourceId));
    await tx.update(places).set({ status: "merged", mergedIntoId: targetId }).where(eq(places.id, sourceId));

    await writeAudit(tx, {
      actor: staffAudit(staff), action: "place.merge", entityType: "place", entityId: sourceId,
      before: { status: source.status, slug: source.slug },
      after: {
        status: "merged", mergedIntoId: targetId,
        moved: { photos: movedPhotos.length, identifiers: movedIdentifiers.length, planItems: movedPlanItems.length },
      },
    });
    return { target, slugs: await destinationSlugs(tx, [source.destinationId, target.destinationId]) };
  });

  revalidatePublicData(slugs);
  await enqueueSeoRefresh({ placeIds: [sourceId, targetId] });
  return target;
}
