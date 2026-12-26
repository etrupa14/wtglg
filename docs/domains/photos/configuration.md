# Photos — configuration

Env var names come from `web/.env.example` (values there are local placeholders; never commit real credentials).

| Type | Name | Purpose | Values / default |
|---|---|---|---|
| Env var | `S3_ENDPOINT` | Custom S3 endpoint; set only for S3Mock locally | unset in production (AWS default) |
| Env var | `S3_REGION` | Bucket region | default `ap-northeast-1` |
| Env var | `S3_BUCKET` | Photos bucket (required; throws if missing) | Terraform output `photos_bucket` |
| Env var | `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Static credentials, used only when both are set (local and production) | production sets them to the key of the `wtggrlg-server` IAM user (Lightsail has no instance role) |
| Env var | `S3_FORCE_PATH_STYLE` | Path-style addressing (S3Mock) | `"true"` locally |
| Env var | `PHOTO_PUBLIC_BASE_URL` | Base URL prepended to stored keys for display | local: S3Mock bucket URL; prod: Terraform output `photo_public_base_url` (CloudFront) |
| Env var | `JOBS_DISABLED` | `1` turns off pg-boss workers and enqueueing | default on |
| Env var | `DATABASE_URL` | Also used by pg-boss (schema `pgboss`) | — |
| Terraform var | `extra_cors_origins` | Additional origins allowed to PUT to the bucket (e.g. a staging host) | `infra/variables.tf`; the app domain is always included |
| Terraform | Bucket versioning | Overwritten or deleted photo objects are kept as noncurrent versions, expired after 30 days | `aws_s3_bucket_versioning.photos`, lifecycle rule `expire-old-versions` in `infra/s3_cloudfront.tf` |
| Constant | `MAX_LONG_EDGE` / `JPEG_QUALITY` | Browser-side downscale and re-encode | 2560 px / 0.85 (`web/src/components/photos/prepare-image.ts`) |
| Constant | `MAX_SOURCE_BYTES` | Largest file the browser will try to decode | 80 MB |
| Rate limit | Guest photo uploads | Upload requests per window, per guest id and per IP, process-local | 10 per hour each (`web/src/app/[city]/[place]/photo-actions.ts`); limiter keeps at most 5000 keys (`web/src/lib/rate-limit.ts`) |
| Constant | Staff preview URL lifetime | Presigned GET for private images on admin pages | 600 s (`previewUrlFor` in `web/src/lib/photos/admin.ts`) |
| Constant | Review page limit | Pending photos shown on `/admin/photos` | 100 (`LIMIT` in `web/src/app/admin/(console)/photos/page.tsx`) |
| Constant | `ALLOWED_IMAGE_TYPES` | Upload types | `image/jpeg`, `image/png`, `image/webp` (`web/src/lib/storage/index.ts`) |
| Constant | `MAX_UPLOAD_BYTES` | Upload size cap | 15 MB |
| Constant | `UPLOAD_URL_EXPIRY_SECONDS` | Presigned PUT lifetime | 600 |
| Constant | `VARIANT_WIDTHS` | WebP variant widths | 480, 960, 1600 (`web/src/lib/images/index.ts`) |
| Constant | `WEBP_QUALITY` / `MAX_PIXELS` | Encoding quality / input pixel limit | 80 / 40,000,000 |
| Constant | `ALLOWED_FORMATS` | Real image formats accepted by processing (read from the bytes) | `jpeg`, `png`, `webp` (`web/src/lib/images/index.ts`) |
| Constant | `PUBLIC_CACHE` | Cache-Control on the `public/` copies (private `processed/` variants have none) | `public, max-age=31536000, immutable` (`web/src/lib/photos/intake.ts`) |
| Key layout | `originalKey` / `processedVariantKey` / `variantKey` | Where objects live | `originals/<place>/<photo>`, `processed/<place>/<photo>/<w>.webp`, `public/<place>/<photo>/<w>.webp` (`web/src/lib/storage/index.ts`) |
| Queue | `photo.process` | pg-boss queue options | retryLimit 5, retryDelay 15 s, backoff, retryDelayMax 600 s, expire 300 s; worker batchSize 1, localConcurrency 1 (`web/src/lib/jobs/index.ts`) |
| Local service | `storage` in `compose.yaml` | S3Mock on :9090, bucket `wtglg-photos` | no auth |
