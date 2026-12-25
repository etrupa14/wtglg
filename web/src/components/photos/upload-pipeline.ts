import { photoErrorMessage } from "./messages";
import { putWithProgress, type PreparedImage } from "./prepare-image";
import type { PhotoUploadActions, UploadRequestInput } from "./types";

export type UploadStage = "requesting" | "uploading" | "confirming";

export type UploadOutcome =
  | { ok: true; photoId: string }
  | {
      ok: false;
      message: string;
      /** Set when the file is already in storage and only the confirm failed: pass it back as `resumeId` to retry just that step. */
      resumeId: string | null;
    };

/**
 * The upload core shared by the single and the batch uploader: request a presigned URL (server action) ->
 * PUT straight to storage -> confirm (server action). Never throws; the outcome says what to tell the person.
 * If the PUT succeeded but the confirm failed with a retryable error, `resumeId` lets the next attempt repeat only the confirm.
 */
export async function runUpload(opts: {
  actions: PhotoUploadActions;
  /** What to send with the request (everything but the file's type and size, which come from `prepared`). */
  fields: Omit<UploadRequestInput, "contentType" | "sizeBytes">;
  prepared: PreparedImage;
  resumeId?: string | null;
  onStage?: (stage: UploadStage) => void;
  onProgress?: (fraction: number) => void;
  /** Receives a function that cancels the PUT in flight. */
  onAbortable?: (abort: (() => void) | null) => void;
}): Promise<UploadOutcome> {
  const { actions, fields, prepared, onStage, onProgress, onAbortable } = opts;
  let uploadedId = opts.resumeId ?? null;
  try {
    let photoId = uploadedId;
    if (!photoId) {
      onStage?.("requesting");
      const req = await actions.requestUpload({ ...fields, contentType: prepared.contentType, sizeBytes: prepared.blob.size });
      if (!req.ok) return { ok: false, message: photoErrorMessage(req.code), resumeId: null };
      onStage?.("uploading");
      try {
        await putWithProgress({
          url: req.uploadUrl,
          headers: req.headers,
          blob: prepared.blob,
          onProgress: (f) => onProgress?.(f),
          onStart: (abort) => onAbortable?.(abort),
        });
      } catch {
        return { ok: false, message: "The upload didn't go through. Check your connection and try again.", resumeId: null };
      } finally {
        onAbortable?.(null);
      }
      photoId = req.photoId;
      uploadedId = photoId;
    }
    onStage?.("confirming");
    onProgress?.(1);
    const done = await actions.confirmUpload(photoId);
    if (!done.ok) {
      // Upload invalid/missing: the stored copy is unusable, so a retry must start from a fresh request.
      const retryConfirmOnly = done.code === "unexpected" || done.code === "rate_limited";
      return { ok: false, message: photoErrorMessage(done.code), resumeId: retryConfirmOnly ? photoId : null };
    }
    return { ok: true, photoId };
  } catch {
    return { ok: false, message: photoErrorMessage("unexpected"), resumeId: uploadedId };
  }
}
