"use server";

import { expandMapsLink } from "@/lib/maps-links";
import { headers } from "next/headers";
import { failed, type ActionState } from "@/app/admin/_lib/form";
import { emailSchema, nicknameSchema } from "@/lib/guests/fields";
import { saveGuestEmail, saveGuestNickname } from "@/lib/guests/profile";
import { ensureGuestWithinLimit, getGuestId } from "@/lib/guests/session";
import { errorCode } from "@/lib/log";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { SubmissionRateLimitError, SubmissionValidationError, isRequestReason, submitEdit, submitNewPlace, submitReport, type Relationship, type ReportReason } from "@/lib/submissions";

const THANKS: ActionState = { ok: true };

// Every action costs something before the service's own limits run: a database write for a new guest, an outbound
// fetch to expand a Maps link. So this cap comes first, per client address (IPv6 by /64). Process-local, like the others.
const actionLimiter = createRateLimiter({ windowMs: 60 * 60_000, max: 30 });

/**
 * Admission for one submission: the per-IP caps, then the guest. Throws SubmissionRateLimitError when over.
 * Must run before `expandMapsLink` or anything else that does work for the request.
 */
async function admit(): Promise<{ guestId: string; ip: string }> {
  const ip = clientIp(await headers());
  if (!actionLimiter.allow(ip)) throw new SubmissionRateLimitError();
  const guestId = await ensureGuestWithinLimit(ip);
  if (!guestId) throw new SubmissionRateLimitError();
  return { guestId, ip };
}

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
async function locationOf(formData: FormData): Promise<string | { lat: number; lng: number }> {
  const lat = Number(text(formData, "lat"));
  const lng = Number(text(formData, "lng"));
  if (text(formData, "lat") && text(formData, "lng") && Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  return expandMapsLink(text(formData, "location"));
}

export async function suggestPlace(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (isBot(formData)) return THANKS;
  const nickname = nicknameSchema.safeParse(text(formData, "nickname"));
  if (!nickname.success) return failed("Fix the highlighted fields.", formData, { nickname: nickname.error.issues[0].message });
  try {
    const { guestId, ip } = await admit();
    await submitNewPlace(
      {
        name: text(formData, "name"),
        destinationId: text(formData, "destinationId"),
        categoryId: text(formData, "categoryId"),
        location: await locationOf(formData),
        area: text(formData, "area"),
        address: text(formData, "address"),
        why: text(formData, "why"),
        links: text(formData, "links"),
      },
      guestId,
      { ip },
    );
    // The suggestion is saved: a failure here must not make them send it twice.
    if (formData.has("nickname")) {
      await saveGuestNickname(guestId, nickname.data).catch((err) => console.error("[suggest] nickname not saved:", errorCode(err)));
    }
    return THANKS;
  } catch (err) {
    return toState(err, formData);
  }
}

/** Asked after a suggestion, never before. Only for someone who already has a guest id, so it can't create guests. */
export async function leaveEmail(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (isBot(formData)) return THANKS;
  const email = emailSchema.safeParse(text(formData, "email"));
  if (!email.success) return failed("Check the email.", formData, { email: email.error.issues[0].message });
  try {
    if (!actionLimiter.allow(clientIp(await headers()))) throw new SubmissionRateLimitError();
    const guestId = await getGuestId();
    if (!guestId) return failed("We couldn't link that to your suggestion. Cookies may be off in this browser.", formData);
    await saveGuestEmail(guestId, email.data);
    return THANKS;
  } catch (err) {
    return toState(err, formData);
  }
}

const EDIT_FIELDS = ["name", "address", "phone", "website", "hours", "description"] as const;

export async function suggestEdit(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (isBot(formData)) return THANKS;
  try {
    const { guestId, ip } = await admit();
    const changes: Record<string, string> = {};
    for (const field of EDIT_FIELDS) if (formData.has(field)) changes[field] = text(formData, field);
    const pin = (await expandMapsLink(text(formData, "location"))).trim();
    if (pin) Object.assign(changes, { location: pin });
    await submitEdit(text(formData, "placeId"), changes, guestId, { note: text(formData, "note"), ip });
    return THANKS;
  } catch (err) {
    return toState(err, formData);
  }
}

export async function reportPlace(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (isBot(formData)) return THANKS;
  try {
    const { guestId, ip } = await admit();
    const reason = text(formData, "reason") as ReportReason;
    // Name, email and relationship only travel with a removal request; anything else ignores them.
    const request = isRequestReason(reason)
      ? {
          name: text(formData, "name"),
          email: text(formData, "email"),
          relationship: (text(formData, "relationship") || undefined) as Relationship | undefined,
          photos: reason === "photo_removal" ? photoChoice(text(formData, "photo")) : undefined,
        }
      : {};
    await submitReport(text(formData, "placeId"), reason, guestId, {
      note: text(formData, "details"),
      ...request,
      ip,
    });
    return THANKS;
  } catch (err) {
    return toState(err, formData, { note: "details", photos: "photo" });
  }
}

/** The photo radio: "all", one photo id, or nothing picked. */
function photoChoice(value: string): "all" | string[] | undefined {
  if (!value) return undefined;
  return value === "all" ? "all" : [value];
}
