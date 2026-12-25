"use server";

import { headers } from "next/headers";
import { ensureGuestWithinLimit } from "@/lib/guests/session";
import { InviteError, confirmBusinessPhotoUpload, markOpened, requestBusinessPhotoUpload, respond, type RespondResult } from "@/lib/invites";
import { failure, parseUploadInput } from "@/lib/photos/result";
import { clientIp } from "@/lib/rate-limit";
import type { ConfirmUploadResult, RequestUploadResult } from "@/components/photos/types";

/**
 * Server actions for the business's private preview. The token is the only credential: every action
 * re-checks it (hash lookup, expiry, revoked, already answered) in the service. Nothing else from the
 * browser decides which place is touched.
 */

export type RespondActionResult =
  | { ok: true; result: RespondResult }
  | { ok: false; code: InviteError["code"] | "unexpected"; message: string; fieldErrors: Record<string, string> };

const asToken = (v: unknown) => (typeof v === "string" ? v.slice(0, 100) : "");

export async function respondAction(token: unknown, input: unknown): Promise<RespondActionResult> {
  try {
    const ip = clientIp(await headers());
    const result = await respond(asToken(token), (typeof input === "object" && input ? input : {}) as Parameters<typeof respond>[1], { ip });
    return { ok: true, result };
  } catch (err) {
    if (err instanceof InviteError) return { ok: false, code: err.code, message: err.message, fieldErrors: err.fieldErrors };
    console.error("[invites] respond failed:", err instanceof Error ? err.name : "error");
    return { ok: false, code: "unexpected", message: "Something went wrong on our side. Please try again.", fieldErrors: {} };
  }
}

/** Called once from the browser when the page is shown, so link-preview bots don't count as "opened". */
export async function openedAction(token: unknown): Promise<void> {
  try {
    await markOpened(asToken(token));
  } catch (err) {
    console.error("[invites] markOpened failed:", err instanceof Error ? err.name : "error");
  }
}

function uploadFailure(err: unknown): { ok: false; code: "rate_limited" | "place_unavailable" } | ReturnType<typeof failure> {
  if (err instanceof InviteError) return { ok: false, code: err.code === "rate_limited" ? "rate_limited" : "place_unavailable" };
  return failure(err);
}

export async function requestUploadAction(token: unknown, raw: unknown): Promise<RequestUploadResult> {
  try {
    const input = parseUploadInput({ ...(typeof raw === "object" && raw ? raw : {}), placeId: "from-invite" }, { allowCredit: false });
    if (!input) return { ok: false, code: "invalid" };
    const ip = clientIp(await headers());
    const guestId = await ensureGuestWithinLimit(ip);
    if (!guestId) return { ok: false, code: "rate_limited" };
    const { placeId: _ignored, ...rest } = input;
    void _ignored;
    return { ok: true, ...(await requestBusinessPhotoUpload(asToken(token), rest, guestId, { ip })) };
  } catch (err) {
    return uploadFailure(err);
  }
}

export async function confirmUploadAction(token: unknown, photoId: unknown): Promise<ConfirmUploadResult> {
  try {
    if (typeof photoId !== "string") return { ok: false, code: "invalid" };
    const guestId = await ensureGuestWithinLimit(clientIp(await headers()));
    if (!guestId) return { ok: false, code: "rate_limited" };
    await confirmBusinessPhotoUpload(asToken(token), photoId, guestId);
    return { ok: true };
  } catch (err) {
    return uploadFailure(err);
  }
}
