"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { errorCode } from "@/lib/log";
import { DuplicateIdentifierError, InvalidPlaceStateError, PlaceNotFoundError, PlaceValidationError } from "@/lib/places";
import {
  SubmissionError,
  SubmissionValidationError,
  approveSubmission,
  mergeSubmission,
  rejectSubmission,
} from "@/lib/submissions";
import { failed, type ActionState } from "../../_lib/form";

const text = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
};

/** What went wrong, in words for staff. Unknown errors are logged by code only and shown generically. */
function explain(err: unknown, formData: FormData): ActionState {
  if (err instanceof SubmissionValidationError) return failed(err.message, formData, err.fieldErrors);
  if (err instanceof SubmissionError) return failed(err.message, formData);
  if (err instanceof DuplicateIdentifierError) {
    return failed(`A link in this suggestion already belongs to "${err.existing.name}". Merge it into that place instead.`, formData);
  }
  if (err instanceof PlaceValidationError || err instanceof InvalidPlaceStateError || err instanceof PlaceNotFoundError) return failed(err.message, formData);
  console.error("[queue] decision failed:", errorCode(err));
  return failed("Something went wrong. Nothing was changed; try again.", formData);
}

function finish(formData: FormData, done: "approved" | "rejected" | "merged" | "handled"): never {
  revalidatePath("/admin/queue");
  revalidatePath("/admin/review");
  redirect(`/admin/review?${new URLSearchParams({ done })}`);
}

const NUMERIC = new Set(["lat", "lng"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NEW_PLACE_FIELDS = ["name", "categoryId", "area", "address", "lat", "lng", "description", "tip", "phone", "website", "hours"] as const;
const EDIT_FIELDS = ["name", "description", "area", "address", "phone", "website", "hours", "tip", "categoryId"] as const;

function number(formData: FormData, key: string): number {
  const raw = text(formData, key);
  return raw === "" ? Number.NaN : Number(raw);
}

export async function approveNewPlace(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const overrides: Record<string, unknown> = {};
  for (const field of NEW_PLACE_FIELDS) overrides[field] = NUMERIC.has(field) ? number(formData, field) : text(formData, field);
  if (Number.isNaN(overrides.lat) || Number.isNaN(overrides.lng)) return failed("Latitude and longitude must be numbers.", formData, { lat: "Enter a number.", lng: "Enter a number." });
  try {
    await approveSubmission(text(formData, "id"), staff, overrides);
  } catch (err) {
    return explain(err, formData);
  }
  finish(formData, "approved");
}

export async function approveEdit(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const overrides: Record<string, unknown> = {};
  for (const field of EDIT_FIELDS) if (formData.get(`apply_${field}`) === "on") overrides[field] = text(formData, `value_${field}`);
  if (formData.get("apply_location") === "on") {
    overrides.lat = number(formData, "value_lat");
    overrides.lng = number(formData, "value_lng");
  }
  try {
    await approveSubmission(text(formData, "id"), staff, overrides);
  } catch (err) {
    return explain(err, formData);
  }
  finish(formData, "approved");
}

export async function approveReport(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  try {
    const removePhotoIds = formData.getAll("removePhoto").filter((v): v is string => typeof v === "string" && UUID.test(v));
    await approveSubmission(text(formData, "id"), staff, { hidePlace: formData.get("hidePlace") === "on", removePhotoIds, note: text(formData, "note") });
  } catch (err) {
    return explain(err, formData);
  }
  finish(formData, "handled");
}

export async function reject(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  try {
    await rejectSubmission(text(formData, "id"), staff, text(formData, "note"));
  } catch (err) {
    return explain(err, formData);
  }
  finish(formData, "rejected");
}

export async function merge(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  try {
    await mergeSubmission(text(formData, "id"), staff, text(formData, "targetPlaceId"));
  } catch (err) {
    return explain(err, formData);
  }
  finish(formData, "merged");
}
