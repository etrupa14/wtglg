import type { PhotoIntakeError } from "@/lib/photos/intake";

/** Everything a photo upload action can fail with: the intake codes plus the ones added around them. */
export type PhotoErrorCode = PhotoIntakeError["code"] | "rate_limited" | "unexpected";

export type UploadRequestInput = {
  placeId: string;
  contentType: string;
  sizeBytes: number;
  caption?: string;
  credit?: string;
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
