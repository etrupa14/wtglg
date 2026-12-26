"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/session";
import { can, canViewPlace } from "@/lib/permissions";
import { uploadProgress, placeAccess, type UploadProgress } from "@/lib/photos/admin";
import { reorderPhotos, setPhotosStatus, type BatchStatusResult } from "@/lib/photos/batch";
import { PhotoIntakeError, confirmPhotoUploaded, requestStaffPhotoUpload, setCoverPhoto } from "@/lib/photos/intake";
import { failure, parseUploadInput } from "@/lib/photos/result";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import type { ConfirmUploadResult, RequestUploadResult } from "@/components/photos/types";

// Staff are trusted but a stuck loop or a stolen session shouldn't fill the bucket: 150 upload requests per hour
// per staff member (five full batches of 30) and 300 per IP (a shared office). Process-local; see lib/rate-limit.ts.
const HOUR = 60 * 60 * 1000;
const perStaff = createRateLimiter({ windowMs: HOUR, max: 150 });
const perIp = createRateLimiter({ windowMs: HOUR, max: 300 });

/** Step 1 for staff. The actor comes from the session; requestStaffPhotoUpload checks canEditPlace (and photo.approve for "publish when ready") for the place's destination. */
export async function requestStaffUpload(raw: unknown): Promise<RequestUploadResult> {
  const staff = await requireStaff();
  try {
    const input = parseUploadInput(raw, { allowCredit: true, allowPublish: true });
    if (!input) return { ok: false, code: "invalid" };
    if (!perStaff.allow(staff.id) || !perIp.allow(clientIp(await headers()))) return { ok: false, code: "rate_limited" };
    return { ok: true, ...(await requestStaffPhotoUpload(input, staff)) };
  } catch (err) {
    return failure(err);
  }
}

/** Step 2: only the staff member who requested the upload can confirm it. */
export async function confirmStaffUpload(photoId: unknown): Promise<ConfirmUploadResult> {
  const staff = await requireStaff();
  try {
    if (typeof photoId !== "string") return { ok: false, code: "invalid" };
    await confirmPhotoUploaded(photoId, { staffId: staff.id });
    return { ok: true };
  } catch (err) {
    return failure(err);
  }
}

const placeIdSchema = z.uuid();

/** Processing progress of photos just uploaded to this place (polled by the batch uploader). Needs to be able to open the place, or photo.approve here. */
export async function photoProgressAction(placeId: unknown, ids: unknown): Promise<UploadProgress[]> {
  const staff = await requireStaff();
  const parsed = placeIdSchema.safeParse(placeId);
  if (!parsed.success) return [];
  const place = await placeAccess(parsed.data);
  if (!place || !(canViewPlace(staff, place) || can(staff, "photo.approve", { destinationId: place.destinationId }))) return [];
  return uploadProgress(parsed.data, ids);
}

export type ManageResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };

function fail(err: unknown): { ok: false; message: string } {
  if (err instanceof PhotoIntakeError) return { ok: false, message: err.message };
  console.error("[photos] unexpected error:", err instanceof Error ? err.name : "error");
  return { ok: false, message: "Something went wrong on our side. Please try again." };
}

const statusSchema = z.enum(["pending", "approved", "rejected"]);

/** Approve, reject or move back to pending up to 50 photos of this place. Per-photo results; one failure never stops the others. */
export async function batchPhotoStatusAction(placeId: unknown, ids: unknown, status: unknown): Promise<ManageResult<BatchStatusResult>> {
  const staff = await requireStaff();
  try {
    const s = statusSchema.safeParse(status);
    if (!s.success) return { ok: false, message: "Unknown status." };
    return { ok: true, ...(await setPhotosStatus(String(placeId), ids, s.data, staff)) };
  } catch (err) {
    return fail(err);
  }
}

/** Make one approved photo the main photo. Unapproved photos are refused with a message (approve first). */
export async function makeMainPhotoAction(placeId: unknown, photoId: unknown): Promise<ManageResult> {
  const staff = await requireStaff();
  try {
    if (!placeIdSchema.safeParse(placeId).success || !placeIdSchema.safeParse(photoId).success) return { ok: false, message: "Photo not found." };
    await setCoverPhoto(String(placeId), String(photoId), staff);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Save the order of this place's photos. */
export async function reorderPhotosAction(placeId: unknown, ids: unknown): Promise<ManageResult> {
  const staff = await requireStaff();
  try {
    await reorderPhotos(String(placeId), ids, staff);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
