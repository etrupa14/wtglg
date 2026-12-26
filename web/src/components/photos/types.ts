import type { PhotoIntakeError } from "@/lib/photos/intake";
import type { PhotoSource } from "@/lib/photos/source";

/** Everything a photo upload action can fail with: the intake codes plus the ones added around them. */
export type PhotoErrorCode = PhotoIntakeError["code"] | "rate_limited" | "unexpected";

export type UploadRequestInput = {
  placeId: string;
  contentType: string;
  sizeBytes: number;
  caption?: string;
  credit?: string;
  /** Staff only: where it came from, an optional link to the post, and the checklist tick for social/website photos. */
  source?: PhotoSource;
  sourceUrl?: string;
  checklistConfirmed?: boolean;
  rightsConfirmed: boolean;
  /** Staff with photo.approve only: approve automatically once processing is done. Dropped for guests. */
  publishWhenReady?: boolean;
};

export type RequestUploadResult =
  | { ok: true; photoId: string; uploadUrl: string; headers: Record<string, string> }
  | { ok: false; code: PhotoErrorCode };

export type ConfirmUploadResult = { ok: true } | { ok: false; code: PhotoErrorCode };

/** The two server actions an uploader needs; guests and staff each pass their own. */
export type PhotoUploadActions = {
  requestUpload: (input: UploadRequestInput) => Promise<RequestUploadResult>;
  confirmUpload: (photoId: string) => Promise<ConfirmUploadResult>;
};
