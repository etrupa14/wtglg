# Photos — architecture

```mermaid
flowchart LR
  Browser["Browser (upload UI — not built yet)"]
  Intake["lib/photos/intake.ts<br/>request / confirm / process / status / cover"]
  Storage["lib/storage<br/>S3 client, presign, HEAD"]
  Images["lib/images<br/>sharp → WebP variants"]
  Jobs["lib/jobs<br/>pg-boss queue photo.process"]
  Instr["instrumentation.ts<br/>startWorkers()"]
  DB[("Postgres<br/>photos, audit_log, pgboss schema")]
  S3[("S3 bucket<br/>originals/ (private)<br/>public/ (variants)")]
  CF["CloudFront<br/>public/* only"]
  Data["lib/data<br/>approved photos per place"]
  Url["lib/photos/url.ts<br/>photoSrc / pickVariant"]
  Page["[city]/[place] page<br/>PhotoView + credits"]

  Browser -->|1. request| Intake
  Intake --> Storage
  Browser -->|2. PUT original via presigned URL| S3
  Browser -->|3. confirm| Intake
  Intake -->|enqueue| Jobs
  Instr --> Jobs
  Jobs -->|worker| Intake
  Intake --> Images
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
| Storage | `web/src/lib/storage/index.ts` | S3 client (S3Mock locally via endpoint + path style), allowed types, 15 MB limit, key layout, presigned PUT, put/get/delete/HEAD |
| Image processing | `web/src/lib/images/index.ts` | `processImage`: EXIF rotate, strip metadata, 480/960/1600 WebP (q80, no upscaling), ~16px WebP data-URL placeholder, 100 MP input limit |
| Intake service | `web/src/lib/photos/intake.ts` | `requestPhotoUpload`, `confirmPhotoUploaded`, `processPhoto`, `setPhotoStatus`, `setCoverPhoto`, `PhotoIntakeError` codes |
| URL helpers | `web/src/lib/photos/url.ts` | `publicPhotoUrl` (absolute URLs pass through; otherwise `PHOTO_PUBLIC_BASE_URL` + key), `pickVariant`, `photoSrc` |
| Job queue | `web/src/lib/jobs/index.ts` | pg-boss singleton in schema `pgboss`, queue `photo.process`, `enqueuePhotoProcessing`, `startWorkers`, `stopJobs` |
| Worker boot | `web/src/instrumentation.ts` | Starts workers in the Node runtime only; skipped during `next build` and when `JOBS_DISABLED=1` |
| Public reads | `web/src/lib/data/index.ts` | `queryPublicPlaces` loads approved photos for approved places, ordered cover first, then `sort_order`, then `created_at`; maps rows to `Photo` via `photoSrc(row, 960)` |
| Photo view | `web/src/components/PhotoView.tsx` | Plain `<img>` (lazy unless `eager`), or a tinted placeholder with the category icon when there is no `src` |
| Place page | `web/src/app/[city]/[place]/page.tsx` | Horizontal photo strip; each figure shows `Photo: <credit>` linked to `source_url` when present |
| Permissions | `web/src/lib/permissions.ts` | `photo.approve` → admin and moderator, destination-scoped |
| Sample photos | `web/src/lib/data/sample-photos.json`, `web/src/lib/data/sample.ts`, `web/scripts/fetch-sample-photos.mjs`, `web/scripts/seed.ts` | Dev-only Wikimedia Commons search; JSON of hotlinked thumbnails with author/licence; seeded as approved photos whose `storage_key` is the absolute Commons URL |

## Infrastructure

| Component | Path | Responsibility |
|---|---|---|
| Photos bucket | `infra/s3_cloudfront.tf` | Private bucket, SSE, CORS for `PUT/GET/HEAD` from the app domain (+ `extra_cors_origins`), abort incomplete multipart uploads after 1 day |
| CloudFront | `infra/s3_cloudfront.tf` | OAC; bucket policy lets CloudFront read `public/*` only — `originals/` stays private |
| Outputs | `infra/outputs.tf` | `photo_public_base_url` → `PHOTO_PUBLIC_BASE_URL`, `photos_bucket` → `S3_BUCKET` |
| Local S3 | `compose.yaml` (`storage` service) | S3Mock on :9090 with bucket `wtglg-photos` (no auth) |

## External dependencies

- **Amazon S3** (S3Mock locally) — originals and variants.
- **CloudFront** — public delivery of `public/*`.
- **pg-boss** — job queue stored in Postgres; runs inside the web server process.
- **sharp** (libvips) — decoding/resizing; prebuilt binaries have no HEIC support.
- **Wikimedia Commons** — sample photos are hotlinked as Wikimedia thumbnail URLs (sample data only).
