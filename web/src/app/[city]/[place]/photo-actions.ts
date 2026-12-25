"use server";

import { headers } from "next/headers";
import { ensureGuestWithinLimit } from "@/lib/guests/session";
import { confirmPhotoUploaded, requestGuestPhotoUpload } from "@/lib/photos/intake";
import { failure, parseUploadInput } from "@/lib/photos/result";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import type { ConfirmUploadResult, RequestUploadResult } from "@/components/photos/types";

// 10 upload requests per hour, counted separately per visitor and per IP (a shared Wi-Fi gets the IP cap,
// a cookie-clearing bot still hits it). Process-local; see lib/rate-limit.ts.
const HOUR = 60 * 60 * 1000;
const perGuest = createRateLimiter({ windowMs: HOUR, max: 10 });
const perIp = createRateLimiter({ windowMs: HOUR, max: 10 });

/** Step 1: the visitor wants to upload. The guest id comes from the httpOnly cookie, never from the arguments. */
export async function requestPhotoUpload(raw: unknown): Promise<RequestUploadResult> {
  try {
    const input = parseUploadInput(raw, { allowCredit: false });
    if (!input) return { ok: false, code: "invalid" };
    const ip = clientIp(await headers());
    if (!perIp.allow(ip)) return { ok: false, code: "rate_limited" };
    const guestId = await ensureGuestWithinLimit(ip);
    if (!guestId || !perGuest.allow(guestId)) return { ok: false, code: "rate_limited" };
    return { ok: true, ...(await requestGuestPhotoUpload(input, guestId)) };
  } catch (err) {
    return failure(err);
  }
}

/** Step 2: the browser has PUT the file. Only the guest who requested it can confirm. */
export async function confirmPhotoUpload(photoId: unknown): Promise<ConfirmUploadResult> {
  try {
    if (typeof photoId !== "string") return { ok: false, code: "invalid" };
    const guestId = await ensureGuestWithinLimit(clientIp(await headers()));
    if (!guestId) return { ok: false, code: "rate_limited" };
    await confirmPhotoUploaded(photoId, { guestId });
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}
