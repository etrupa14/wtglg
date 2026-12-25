"use server";

import { headers } from "next/headers";
import { failed, type ActionState } from "@/app/admin/_lib/form";
import { ensureGuest } from "@/lib/guests/session";
import { errorCode } from "@/lib/log";
import { clientIp } from "@/lib/rate-limit";
import { SubmissionRateLimitError, SubmissionValidationError, submitEdit, submitNewPlace, submitReport, type ReportReason } from "@/lib/submissions";

const THANKS: ActionState = { ok: true };

const text = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
};

/** Bots fill every field; people never see this one. Pretend it worked. */
const isBot = (formData: FormData) => text(formData, "company").trim() !== "";

/** `rename` maps a service field name to the name of the form field that carries it (the report form calls its note "details"). */
function toState(err: unknown, formData: FormData, rename: Record<string, string> = {}): ActionState {
  if (err instanceof SubmissionValidationError) {
    const fieldErrors = Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [rename[k] ?? k, v]));
    const keys = Object.keys(fieldErrors);
    const general = keys.every((k) => k === "form" || k === "place");
    return failed(general ? err.message : "Fix the highlighted fields.", formData, fieldErrors);
  }
  if (err instanceof SubmissionRateLimitError) return failed(err.message, formData);
  console.error("[suggest] submission failed:", errorCode(err));
  return failed("Something went wrong on our side. Please try again in a moment.", formData);
}

/** Pin from the "my location" button (lat/lng fields), else whatever was pasted. */
function locationOf(formData: FormData): string | { lat: number; lng: number } {
  const lat = Number(text(formData, "lat"));
  const lng = Number(text(formData, "lng"));
  if (text(formData, "lat") && text(formData, "lng") && Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  return text(formData, "location");
}

export async function suggestPlace(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (isBot(formData)) return THANKS;
  try {
    const guestId = await ensureGuest();
    await submitNewPlace(
      {
        name: text(formData, "name"),
        destinationId: text(formData, "destinationId"),
        categoryId: text(formData, "categoryId"),
        location: locationOf(formData),
        area: text(formData, "area"),
        address: text(formData, "address"),
        why: text(formData, "why"),
        links: text(formData, "links"),
      },
      guestId,
      { ip: clientIp(await headers()) },
    );
    return THANKS;
  } catch (err) {
    return toState(err, formData);
  }
}

const EDIT_FIELDS = ["name", "address", "phone", "website", "hours", "description"] as const;

export async function suggestEdit(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (isBot(formData)) return THANKS;
  try {
    const guestId = await ensureGuest();
    const changes: Record<string, string> = {};
    for (const field of EDIT_FIELDS) if (formData.has(field)) changes[field] = text(formData, field);
    const pin = text(formData, "location").trim();
    if (pin) Object.assign(changes, { location: pin });
    await submitEdit(text(formData, "placeId"), changes, guestId, { note: text(formData, "note"), ip: clientIp(await headers()) });
    return THANKS;
  } catch (err) {
    return toState(err, formData);
  }
}

export async function reportPlace(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (isBot(formData)) return THANKS;
  try {
    const guestId = await ensureGuest();
    await submitReport(text(formData, "placeId"), text(formData, "reason") as ReportReason, guestId, {
      note: text(formData, "details"),
      ip: clientIp(await headers()),
    });
    return THANKS;
  } catch (err) {
    return toState(err, formData, { note: "details" });
  }
}
