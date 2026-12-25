"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, desc, eq, ilike, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { destinations, places } from "@/db/schema";
import { requireCan, requireCanAnywhere, requireStaff } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import {
  DuplicateIdentifierError,
  InvalidPlaceStateError,
  PlaceNotFoundError,
  PlacePermissionError,
  PlaceValidationError,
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
  if (err instanceof PlaceValidationError || err instanceof InvalidPlaceStateError) return failed(err.message, formData);
  if (err instanceof PlacePermissionError) return failed("You can't do that in this destination.", formData);
  if (err instanceof PlaceNotFoundError) return failed("That place no longer exists.", formData);
  if (isUniqueViolation(err)) return failed("Someone saved a place with the same name or identifier a moment ago. Try again.", formData);
  return null;
}

function refreshAdmin(placeId?: string) {
  revalidatePath("/admin/places");
  if (placeId) revalidatePath(`/admin/places/${placeId}`);
}

async function placeScope(id: string) {
  const [row] = await db.select({ destinationId: places.destinationId }).from(places).where(eq(places.id, id)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------- create

export async function createPlaceAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const parsed = createFormSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { intent, facebook, instagram, threads, googlePlaceId, ...fields } = parsed.data;
  // Authorise against the destination being written to (the service checks again).
  await requireCan("place.edit", { destinationId: fields.destinationId });
  if (intent === "approve") await requireCan("place.approve", { destinationId: fields.destinationId });

  let id: string;
  try {
    const created = await createPlace(
      { ...fields, identifierFields: { facebook, instagram, threads, googlePlaceId } },
      { type: "staff", staff, approve: intent === "approve" },
    );
    id = created.id;
  } catch (err) {
    const known = domainFailure(err, formData);
    if (known) return known;
    throw err;
  }
  refreshAdmin();
  redirect(`/admin/places/${id}?saved=${intent === "approve" ? "approved" : "created"}`);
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
  const staff = await requireCanAnywhere("place.edit");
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
  const parsed = editFormSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const { id, ...patch } = parsed.data;
  const scope = await placeScope(id);
  if (!scope) return failed("That place no longer exists.", formData);
  await requireCan("place.edit", { destinationId: scope.destinationId });

  try {
    await updatePlace(id, patch, staff);
  } catch (err) {
    const known = domainFailure(err, formData);
    if (known) return known;
    throw err;
  }
  refreshAdmin(id);
  redirect(`/admin/places/${id}?saved=saved`);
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
  redirect(`/admin/places/${id}?saved=${intent}`);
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
  redirect(`/admin/places/${targetId}?saved=merged`);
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
