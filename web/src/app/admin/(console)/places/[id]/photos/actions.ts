"use server";

import { requireStaff } from "@/lib/auth/session";
import { confirmPhotoUploaded, requestStaffPhotoUpload } from "@/lib/photos/intake";
import { failure, parseUploadInput } from "@/lib/photos/result";
import type { ConfirmUploadResult, RequestUploadResult } from "@/components/photos/types";

/** Step 1 for staff. The actor comes from the session; requestStaffPhotoUpload checks place.edit for the place's destination. */
export async function requestStaffUpload(raw: unknown): Promise<RequestUploadResult> {
  const staff = await requireStaff();
  try {
    const input = parseUploadInput(raw, { allowCredit: true });
    if (!input) return { ok: false, code: "invalid" };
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
