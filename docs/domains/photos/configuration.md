# Photos — configuration

Env var names come from `web/.env.example` (values there are local placeholders; never commit real credentials).

| Type | Name | Purpose | Values / default |
|---|---|---|---|
| Env var | `S3_ENDPOINT` | Custom S3 endpoint; set only for S3Mock locally | unset in production (AWS default) |
| Env var | `S3_REGION` | Bucket region | default `ap-northeast-1` |
| Env var | `S3_BUCKET` | Photos bucket (required; throws if missing) | Terraform output `photos_bucket` |
| Env var | `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Static credentials, used only when both are set (local) | production uses the instance role |
| Env var | `S3_FORCE_PATH_STYLE` | Path-style addressing (S3Mock) | `"true"` locally |
| Env var | `PHOTO_PUBLIC_BASE_URL` | Base URL prepended to stored keys for display | local: S3Mock bucket URL; prod: Terraform output `photo_public_base_url` (CloudFront) |
| Env var | `JOBS_DISABLED` | `1` turns off pg-boss workers and enqueueing | default on |
| Env var | `DATABASE_URL` | Also used by pg-boss (schema `pgboss`) | — |
| Terraform var | `extra_cors_origins` | Additional origins allowed to PUT to the bucket (e.g. a staging host) | `infra/variables.tf`; the app domain is always included |
| Constant | `ALLOWED_IMAGE_TYPES` | Upload types | `image/jpeg`, `image/png`, `image/webp` (`web/src/lib/storage/index.ts`) |
| Constant | `MAX_UPLOAD_BYTES` | Upload size cap | 15 MB |
| Constant | `UPLOAD_URL_EXPIRY_SECONDS` | Presigned PUT lifetime | 600 |
| Constant | `VARIANT_WIDTHS` | WebP variant widths | 480, 960, 1600 (`web/src/lib/images/index.ts`) |
| Constant | `WEBP_QUALITY` / `MAX_PIXELS` | Encoding quality / input pixel limit | 80 / 100,000,000 |
| Constant | `PUBLIC_CACHE` | Cache-Control on variants | `public, max-age=31536000, immutable` (`web/src/lib/photos/intake.ts`) |
| Queue | `photo.process` | pg-boss queue options | retryLimit 5, retryDelay 15 s, backoff, retryDelayMax 600 s, expire 300 s; worker batchSize 1, localConcurrency 2 (`web/src/lib/jobs/index.ts`) |
| Local service | `storage` in `compose.yaml` | S3Mock on :9090, bucket `wtglg-photos` | no auth |
