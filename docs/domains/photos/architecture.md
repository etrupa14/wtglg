# Photos — architecture

```mermaid
flowchart LR
  Browser["Browser<br/>PhotoUploader: shrink / HEIC→JPEG,<br/>presigned PUT with progress"]
  Actions["Server actions<br/>guest: [city]/[place]/photo-actions.ts<br/>staff: admin/places/[id]/photos/actions.ts,<br/>admin/photos/actions.ts"]
  Admin["lib/photos/admin.ts<br/>staff lists, previews, details, re-process"]
  StaffUI["/admin/photos, /admin/places/[id]/photos<br/>PhotoCard + PhotoControls"]
  Intake["lib/photos/intake.ts<br/>request (guest / staff) / confirm / process / status / cover"]
  Perm["lib/permissions.ts<br/>can(): place.edit, photo.approve"]
  Storage["lib/storage<br/>S3 client, presign, HEAD, copy"]
  Images["lib/images<br/>sharp → WebP variants"]
  Jobs["lib/jobs<br/>pg-boss queue photo.process"]
  Instr["instrumentation.ts<br/>startWorkers()"]
  DB[("Postgres<br/>photos, audit_log, pgboss schema")]
  S3[("S3 bucket<br/>originals/ (private)<br/>processed/ (private variants)<br/>public/ (approved copies)")]
  CF["CloudFront<br/>public/* only"]
  Data["lib/data<br/>approved photos per place"]
  Url["lib/photos/url.ts<br/>photoSrc / pickVariant"]
  Page["[city]/[place] page<br/>PhotoView + credits"]

  Browser -->|1. request| Actions
  Actions --> Intake
  Intake --> Storage
  Browser -->|2. PUT original via presigned URL| S3
  Browser -->|3. confirm| Actions
  StaffUI --> Actions
  Actions --> Admin
  Admin -->|presigned GET previews| Storage
  Admin -->|re-process| Jobs
  Intake -->|enqueue| Jobs
  Instr --> Jobs
  Jobs -->|worker| Intake
  Intake --> Images
  Intake --> Perm
  Storage --> S3
  Intake --> DB
  Data --> DB
  Data --> Url
  Page --> Data
  Page -->|img src| CF
  CF --> S3
```

## web

| Component | Path | Responsibility |
|---|---|---|
| `photos` table | `web/src/db/schema.ts` | Photo row: `place_id`, `storage_key` (original), `variants` jsonb, `width`/`height`, `blurhash` (holds the data-URL placeholder), `status`, `is_cover`, `sort_order`, `caption`, `credit`, `source_url`, `submitted_by_guest_id`/`submitted_by_staff_id`, `rights_confirmed_at`, `processed_at` |
| One-cover index | `web/drizzle/0002_one_cover_per_place.sql` | Partial unique index `photos_one_cover_per_place` on `place_id WHERE is_cover` |
| Storage | `web/src/lib/storage/index.ts` | S3 client (S3Mock locally via endpoint + path style), allowed types, 15 MB limit, key layout (`originalKey`, `processedVariantKey`, `variantKey`), presigned PUT, presigned GET (`createDownloadUrl`, staff previews), put/get/delete/HEAD, `copyObject` (server-side copy that sets its own content type and cache headers) |
| Image processing | `web/src/lib/images/index.ts` | `processImage`: checks the real format from the bytes (JPEG, PNG or WebP only), EXIF rotate, strip metadata, 480/960/1600 WebP (q80, no upscaling), ~16px WebP data-URL placeholder, 40 MP input limit, `sharp.cache(false)` |
| Uploader (client) | `web/src/components/photos/PhotoUploader.tsx` | Choose or take a photo, preview, caption (staff also credit), rights tick, request → PUT (XHR with progress, abortable) → confirm; a failed confirm retries only the confirm |
| Browser preparation | `web/src/components/photos/prepare-image.ts` | `classifyFile` (MIME, then extension for HEIC/empty types), `prepareImage` (decode with EXIF orientation, downscale long edge to 2560, re-encode JPEG q0.85 on white; keeps the untouched file when it is already smaller and needs no shrink), `putWithProgress`; `PrepareError` codes `unsupported_type`, `heic_undecodable`, `unreadable`, `too_large` |
| Uploader types/messages | `web/src/components/photos/types.ts`, `messages.ts` | `PhotoUploadActions` (guest and staff pass their own pair), `PhotoErrorCode` = intake codes + `rate_limited` + `unexpected`, one friendly message per code |
| Guest "Add a photo" | `web/src/app/[city]/[place]/AddPhoto.tsx`, `photo-actions.ts` | Button under the photo strip opens the uploader inline. Server actions `requestPhotoUpload` / `confirmPhotoUpload`: guest id from `ensureGuest()` (httpOnly `wtg_guest` cookie), credit dropped, 10 requests/hour per IP and per guest |
| Action helpers | `web/src/lib/photos/result.ts` | `parseUploadInput` (keeps only known fields; credit only when allowed), `failure` (intake error → code; anything else logged and returned as `unexpected`) |
| Rate limiter | `web/src/lib/rate-limit.ts` | Process-local sliding window (`createRateLimiter`), `clientIp` from the first `x-forwarded-for` value |
| Staff photo service | `web/src/lib/photos/admin.ts` | `listPlacePhotos`, `listPendingPhotos` (scoped, oldest first, limit 100), `previewUrlFor` (public keys direct, private keys as 10-minute presigned GET), `updatePhotoDetails` (audit `photo.update_details`), `reprocessPhoto` (audit `photo.reprocess`, re-enqueue), `destinationIdOfPhoto` |
| Staff place photos page | `web/src/app/admin/(console)/places/[id]/photos/` | All photos of a place (cover first, newest first), upload (`StaffPhotoUpload`, needs `place.edit`), per-photo details form and controls; 404 unless the staff member has `place.edit` or `photo.approve` for the destination |
| Photos to review page | `web/src/app/admin/(console)/photos/` | `page.tsx` (pending photos, needs `photo.approve` somewhere), `PhotoCard`, `PhotoControls` (Approve disabled until processed; Reject; Back to pending; Set as cover and Re-process on the place page only), `actions.ts` (server actions, `requireCan("photo.approve", { destinationId })` before any work) |
| Admin nav / queue link | `web/src/app/admin/_components/AdminShell.tsx`, `web/src/app/admin/(console)/queue/page.tsx` | "Photos" nav item for staff with `photo.approve`; the queue shows the pending-photo count linking to `/admin/photos` |
| Intake service | `web/src/lib/photos/intake.ts` | `requestGuestPhotoUpload`, `requestStaffPhotoUpload`, `confirmPhotoUploaded`, `processPhoto` (final write under a row lock), `setPhotoStatus`, `setCoverPhoto`, `PhotoSubmitter` type, `PhotoIntakeError` codes (`rights_required`, `invalid`, `place_not_found`, `place_unavailable`, `photo_not_found`, `upload_missing`, `upload_invalid`, `not_processed`, `not_approved`, `forbidden`) |
| URL helpers | `web/src/lib/photos/url.ts` | `publicPhotoUrl` (absolute URLs pass through; otherwise `PHOTO_PUBLIC_BASE_URL` + key), `pickVariant`, `photoSrc` |
| Job queue | `web/src/lib/jobs/index.ts` | pg-boss singleton in schema `pgboss`, queue `photo.process`, `enqueuePhotoProcessing`, `startWorkers` (one job at a time per process), `stopJobs` |
| Worker boot | `web/src/instrumentation.ts` | Starts workers in the Node runtime only; skipped during `next build` and when `JOBS_DISABLED=1` |
| Public reads | `web/src/lib/data/index.ts` | `queryPublicPlaces` loads approved photos for approved places, ordered cover first, then `sort_order`, then `created_at`; maps rows to `Photo` via `photoSrc(row, 960)` |
| Photo view | `web/src/components/PhotoView.tsx` | Plain `<img>` (lazy unless `eager`), or a tinted placeholder with the category icon when there is no `src` |
| Place page | `web/src/app/[city]/[place]/page.tsx` | Horizontal photo strip (one tinted category tile when there is no approved photo); a figure with a credit shows `Photo: <credit>` linked to `source_url` when present; `AddPhoto` under the strip |
| Permissions | `web/src/lib/permissions.ts` | `photo.approve` (approve, reject, cover, re-process) and `place.edit` (staff upload) → admin and moderator, destination-scoped; editing details needs either. The intake and staff services call `can()` themselves with the place's `destinationId` |
| Sample photos | `web/src/lib/data/sample-photos.json`, `web/src/lib/data/sample.ts`, `web/scripts/fetch-sample-photos.mjs`, `web/scripts/seed.ts` | Dev-only Wikimedia Commons search; JSON of hotlinked thumbnails with author/licence; seeded as approved photos whose `storage_key` is the absolute Commons URL |

## Infrastructure

| Component | Path | Responsibility |
|---|---|---|
| Photos bucket | `infra/s3_cloudfront.tf` | Private bucket, SSE, versioning (overwritten or deleted objects kept as noncurrent versions for 30 days), CORS for `PUT/GET/HEAD` from the app domain (+ `extra_cors_origins`), abort incomplete multipart uploads after 1 day |
| CloudFront | `infra/s3_cloudfront.tf` | OAC; bucket policy lets CloudFront read `public/*` only — `originals/` and `processed/` stay private |
| Outputs | `infra/outputs.tf` | `photo_public_base_url` → `PHOTO_PUBLIC_BASE_URL`, `photos_bucket` → `S3_BUCKET` |
| Local S3 | `compose.yaml` (`storage` service) | S3Mock on :9090 with bucket `wtglg-photos` (no auth) |

## External dependencies

- **Amazon S3** (S3Mock locally) — originals, private processed variants and public copies.
- **CloudFront** — public delivery of `public/*`.
- **pg-boss** — job queue stored in Postgres; runs inside the web server process.
- **sharp** (libvips) — decoding/resizing; prebuilt binaries have no HEIC support (the browser converts HEIC to JPEG before upload where it can decode it).
- **Wikimedia Commons** — sample photos are hotlinked as Wikimedia thumbnail URLs (sample data only).
