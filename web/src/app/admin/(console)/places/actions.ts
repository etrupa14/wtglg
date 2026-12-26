"use server";

import { expandLocationField } from "@/lib/maps-links";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq, ilike, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { destinations, places } from "@/db/schema";
import { requireCan, requireCanAnywhere, requireStaff } from "@/lib/auth/session";
import { can, canAnywhere, canEditPlace, canViewPlace } from "@/lib/permissions";
import { errorCode } from "@/lib/log";
import { recordPlaceSource } from "@/lib/imports";
import { adminPlacePath } from "@/lib/places/admin-path";
import { NeighbourhoodError, createNeighbourhood, findNeighbourhoodByText } from "@/lib/neighbourhoods";
import type { Staff } from "@/lib/auth/session";
import {
  DuplicateIdentifierError,
  InvalidPlaceStateError,
  PlaceNotFoundError,
  PlacePermissionError,
  PlaceValidationError,
  TagValidationError,
  approvePlace,
  createPlace,
  findMatches,
  hidePlace,
  mergePlaces,
  rejectPlace,
  reopenPlace,
  unhidePlace,
  updatePlace,
} from "@/lib/places";
import { failed, invalid, isUniqueViolation, type ActionState } from "../../_lib/form";
import { createFormSchema, duplicateQuerySchema, editFormSchema, formObject, mergeSchema, rejectSchema, type DuplicateQuery } from "./schemas";
import { escapeLike } from "./queries";
import { checkPageLink } from "./page-link";

/** The form field each identifier kind came from, so a collision is shown next to its input. */
const IDENTIFIER_FIELD: Record<string, string> = {
  phone: "phone",
  website_domain: "website",
  facebook_url: "facebook",
  instagram_handle: "instagram",
  threads_handle: "threads",
  google_place_id: "googlePlaceId",
};

/** Maps domain errors to something the form can show. Unknown errors propagate (error boundary + logs). */
function domainFailure(err: unknown, formData: FormData): ActionState | null {
  if (err instanceof DuplicateIdentifierError) {
    const message = `${err.existing.name} already uses this ${err.identifier.kind.replace(/_/g, " ")} (${err.identifier.valueNormalized}). Open it instead of adding a duplicate.`;
    const field = IDENTIFIER_FIELD[err.identifier.kind];
    return failed(message, formData, field ? { [field]: `Already used by ${err.existing.name}.` } : undefined);
  }
  if (err instanceof TagValidationError) {
    if (err.message.startsWith("Unknown tag")) return failed("One of the tags no longer exists. Reload the page and pick again.", formData, { tags: err.message });
    return failed("Check the tags.", formData, { tags: err.message });
  }
  if (err instanceof PlaceValidationError || err instanceof InvalidPlaceStateError) return failed(err.message, formData);
  if (err instanceof PlacePermissionError) return failed("You can't do that in this destination.", formData);
  if (err instanceof PlaceNotFoundError) return failed("That place no longer exists.", formData);
  if (err instanceof NeighbourhoodError) return failed(err.message, formData, { neighbourhoodId: err.message });
  if (isUniqueViolation(err)) return failed("Someone saved a place with the same name or identifier a moment ago. Try again.", formData);
  return null;
}

const LOCATION_HELP = "Paste a Google Maps link or “lat, lng”, e.g. 9.7869, 126.1563.";

/** The form has one Location box: show coordinate errors there rather than under hidden lat/lng. */
function locationErrors(state: ActionState, formData: FormData): ActionState {
  const fe = state.fieldErrors;
  if (!fe || !formData.has("location") || (!fe.lat && !fe.lng)) return state;
  const rest = Object.fromEntries(Object.entries(fe).filter(([k]) => k !== "lat" && k !== "lng"));
  return { ...state, fieldErrors: { ...rest, location: LOCATION_HELP } };
}

function refreshAdmin(placeId?: string) {
  revalidatePath("/admin/places");
  if (placeId) revalidatePath("/admin/places/[city]/[place]", "page");
}

/**
 * The editor's neighbourhood: "Add a new neighbourhood" text is created in the city (or matched to an existing one by
 * name or alias) and becomes the id. Without neighbourhood.manage the name is kept as the place's area text instead
 * (unless it matches a neighbourhood the city already has); whoever reviews the place can add it.
 */
async function pickNeighbourhood(
  fields: { neighbourhoodId?: string | null; newNeighbourhood?: string },
  destinationId: string,
  staff: Staff,
): Promise<{ neighbourhoodId?: string | null; area?: string }> {
  const text = fields.newNeighbourhood?.trim();
  if (!text) return { neighbourhoodId: fields.neighbourhoodId };
  if (!can(staff, "neighbourhood.manage", { destinationId })) {
    const known = await findNeighbourhoodByText(db, destinationId, text);
    return known ? { neighbourhoodId: known.id } : { neighbourhoodId: null, area: text };
  }
  const row = await createNeighbourhood({ destinationId, name: text }, staff);
  return { neighbourhoodId: row.id };
}

async function placeScope(id: string) {
  const [row] = await db.select({ destinationId: places.destinationId, status: places.status, createdById: places.createdById }).from(places).where(eq(places.id, id)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------- create

export async function createPlaceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  await expandLocationField(formData);
  const parsed = createFormSchema.safeParse(formObject(formData));
  if (!parsed.success) return locationErrors(invalid(parsed.error, formData), formData);
  const { intent, facebook: facebookRaw, instagram, threads, googlePlaceId, tags, ...fields } = parsed.data;
  // The Facebook link is optional, but when given it must be a business Page (it identifies the place).
  let facebook = "";
  if (facebookRaw) {
    const page = checkPageLink(facebookRaw);
    if (!page.ok) return failed("Fix the highlighted fields.", formData, { facebook: page.message });
    facebook = page.pageUrl;
  }
  // Authorise against the destination being written to (the service checks again).
  await requireCan("place.contribute", { destinationId: fields.destinationId });
  if (intent === "approve") await requireCan("place.approve", { destinationId: fields.destinationId });
  if (fields.authorVerified && !can(staff, "place.approve", { destinationId: fields.destinationId })) {
    return failed("Only staff who can publish here can mark a place as author verified.", formData, { authorVerified: "You can't verify places in this city." });
  }

  let id: string;
  try {
    const { newNeighbourhood, ...rest } = fields;
    const hood = await pickNeighbourhood({ neighbourhoodId: rest.neighbourhoodId, newNeighbourhood }, rest.destinationId, staff);
    const created = await createPlace(
      { ...rest, ...hood, tagSlugs: tags, identifierFields: { facebook, instagram, threads, googlePlaceId } },
      { type: "staff", staff, approve: intent === "approve" },
    );
    id = created.id;
  } catch (err) {
    const known = domainFailure(err, formData);
    if (known) return known;
    throw err;
  }
  // The Facebook page is kept as the place's source, for reference. The place is already saved, so a failure here is only logged.
  const sent = formData.get("sourceUrl");
  const sourceUrl = typeof sent === "string" && sent.trim() ? sent : facebook;
  if (typeof sourceUrl === "string" && sourceUrl.trim() && canAnywhere(staff, "import.create")) {
    try {
      await recordPlaceSource(staff, { url: sourceUrl, placeId: id });
    } catch (err) {
      console.error("[places] source link not recorded:", errorCode(err));
    }
  }
  refreshAdmin();
  redirect(`${await adminPlacePath(id)}?saved=${intent === "approve" ? "approved" : "created"}`);
}

// ---------------------------------------------------------------- live duplicate check

export type DuplicateCandidate = {
  id: string;
  name: string;
  status: string;
  address: string;
  destinationName: string;
  score: number;
  reasons: string[];
  /** The same identifier (phone, link, ...) is already on that place: saving would be refused. */
  sameIdentifier: boolean;
  canOpen: boolean;
};
export type DuplicateCheck = { ok: true; matches: DuplicateCandidate[] } | { ok: false };

/** Called (debounced) while the form is being filled in. Read-only; names of existing places only. */
export async function checkDuplicates(query: DuplicateQuery): Promise<DuplicateCheck> {
  const staff = await requireCanAnywhere("place.contribute");
  const parsed = duplicateQuerySchema.safeParse(query);
  if (!parsed.success) return { ok: false };
  const { facebook, instagram, threads, googlePlaceId, phone, website, excludePlaceId, ...rest } = parsed.data;
  const matches = await findMatches(
    { ...rest, excludePlaceId, identifierFields: { facebook, instagram, threads, googlePlaceId, phone, website } },
    { limit: 6 },
  );
  const ids = [...new Set(matches.map((m) => m.place.destinationId))];
  const dests = ids.length ? await db.select({ id: destinations.id, name: destinations.name }).from(destinations).where(inArray(destinations.id, ids)) : [];
  const names = new Map(dests.map((d) => [d.id, d.name]));
  return {
    ok: true,
    matches: matches.map((m) => ({
      id: m.place.id,
      name: m.place.name,
      status: m.place.status,
      address: m.place.address,
      destinationName: names.get(m.place.destinationId) ?? "",
      score: m.score,
      reasons: m.reasons,
      sameIdentifier: m.reasons.some((r) => r.startsWith("Same ")),
      canOpen: can(staff, "place.edit", { destinationId: m.place.destinationId }),
    })),
  };
}

// ---------------------------------------------------------------- edit

export async function updatePlaceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  await expandLocationField(formData);
  const parsed = editFormSchema.safeParse(formObject(formData));
  if (!parsed.success) return locationErrors(invalid(parsed.error, formData), formData);
  const { id, tags, newNeighbourhood, ...fields } = parsed.data;
  const patch = { ...fields, tagSlugs: tags };
  const scope = await placeScope(id);
  if (!scope) return failed("That place no longer exists.", formData);
  if (!canViewPlace(staff, scope)) notFound();
  // A collaborator's own place, reviewed while they had it open.
  if (!canEditPlace(staff, scope)) return failed("This place has been reviewed, so you can't change it here anymore. Tell an admin what needs fixing.", formData);
  // Staff without place.approve don't get the field; a forged one is ignored unless allowed (the service checks a real change too).
  if (patch.authorVerified !== undefined && !can(staff, "place.approve", { destinationId: scope.destinationId })) delete patch.authorVerified;
  // Removing Owner verified also needs place.approve (the service refuses it otherwise).
  if (patch.ownerVerified !== undefined && !can(staff, "place.approve", { destinationId: scope.destinationId })) {
    return failed("Only staff who can publish here can remove Owner verified.", formData, { ownerVerified: "You can't change this in this city." });
  }

  try {
    Object.assign(patch, await pickNeighbourhood({ neighbourhoodId: patch.neighbourhoodId, newNeighbourhood }, scope.destinationId, staff));
    await updatePlace(id, patch, staff);
  } catch (err) {
    const known = domainFailure(err, formData);
    if (known) return known;
    throw err;
  }
  refreshAdmin(id);
  redirect(`${await adminPlacePath(id)}?saved=saved`);
}

// ---------------------------------------------------------------- status

const statusSchema = rejectSchema.extend({ intent: z.enum(["approve", "reject", "hide", "unhide", "reopen"]) });

export async function placeStatusAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const parsed = statusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { id, intent, note } = parsed.data;
  if (intent === "reject" && !note) return failed("Add a short note explaining the rejection.", formData, { note: "Add a note." });
  const scope = await placeScope(id);
  if (!scope) return failed("That place no longer exists.", formData);
  await requireCan("place.approve", { destinationId: scope.destinationId });

  try {
    if (intent === "approve") await approvePlace(id, staff);
    else if (intent === "reject") await rejectPlace(id, staff, note || undefined);
    else if (intent === "hide") await hidePlace(id, staff, note || undefined);
    else if (intent === "unhide") await unhidePlace(id, staff);
    else await reopenPlace(id, staff);
  } catch (err) {
    const known = domainFailure(err, formData);
    if (known) return known;
    throw err;
  }
  refreshAdmin(id);
  redirect(`${await adminPlacePath(id)}?saved=${intent}`);
}

// ---------------------------------------------------------------- merge

export async function mergePlaceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const parsed = mergeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { id, targetId } = parsed.data;
  const [source, target] = await Promise.all([placeScope(id), placeScope(targetId)]);
  if (!source || !target) return failed("One of the places no longer exists.", formData);
  await requireCan("place.approve", { destinationId: source.destinationId });
  await requireCan("place.approve", { destinationId: target.destinationId });

  try {
    await mergePlaces(id, targetId, staff);
  } catch (err) {
    const known = domainFailure(err, formData);
    if (known) return known;
    throw err;
  }
  refreshAdmin(id);
  refreshAdmin(targetId);
  redirect(`${await adminPlacePath(targetId)}?saved=merged`);
}

export type MergeTarget = { id: string; name: string; status: string; destinationName: string; address: string };

/** Search box for "merge into": places (not merged/rejected) the staff member can act on. */
export async function searchMergeTargets(rawQuery: string, excludeId: string): Promise<MergeTarget[]> {
  const staff = await requireCanAnywhere("place.approve");
  const q = z.string().trim().min(2).max(120).safeParse(rawQuery);
  if (!q.success || !z.uuid().safeParse(excludeId).success) return [];
  const scoped = staff.role === "moderator" && staff.scopedDestinationIds.length > 0;
  const rows = await db
    .select({ id: places.id, name: places.name, status: places.status, address: places.address, destinationName: destinations.name })
    .from(places)
    .innerJoin(destinations, eq(destinations.id, places.destinationId))
    .where(
      and(
        ilike(places.name, `%${escapeLike(q.data)}%`),
        notInArray(places.status, ["merged", "rejected"]),
        sql`${places.id} <> ${excludeId}`,
        scoped ? inArray(places.destinationId, [...staff.scopedDestinationIds]) : undefined,
      ),
    )
    .orderBy(desc(places.updatedAt))
    .limit(8);
  return rows;
}
