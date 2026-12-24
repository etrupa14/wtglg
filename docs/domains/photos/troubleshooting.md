# Photos — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Browser PUT fails with a CORS error in production | Bucket CORS doesn't list the page's origin | `aws_s3_bucket_cors_configuration.photos` in `infra/s3_cloudfront.tf`; add the host to `extra_cors_origins` |
| Browser PUT returns 403 `SignatureDoesNotMatch` on S3 but worked locally | Browser sent a different `Content-Type` or body length than was signed. S3Mock doesn't enforce signed headers, real S3 does | Send exactly `headers` from `requestPhotoUpload` and the same file whose size was declared |
| Upload fails asking for a checksum header | Checksum settings changed on the S3 client | Keep `requestChecksumCalculation: "WHEN_REQUIRED"` in `web/src/lib/storage/index.ts` |
| `upload_missing` on confirm | PUT never reached the bucket, or URL expired (10 min) | Request a new upload |
| `upload_invalid` on confirm | Object empty, > 15 MB, or not jpeg/png/webp (object is deleted) | Re-upload a supported file; iPhone HEIC must be converted first |
| Photo stays without variants (`processed_at` null) | Workers not running (`JOBS_DISABLED=1`, build phase, edge runtime), job failed all retries, or job expired | Look for `[jobs] failed to start workers` / `[jobs] pg-boss error` in server logs; inspect the `pgboss` schema (job state for queue `photo.process`); re-enqueue with `enqueuePhotoProcessing(photoId)` |
| Job fails with a sharp error | Corrupt image (`failOn: "error"`) or > 100 MP input | Expected; photo should be rejected |
| Approved photo shows a broken image | Approved before processing finished → `photoSrc` falls back to the private `originals/` key, which CloudFront refuses | Wait for processing / re-enqueue; consider requiring `processed_at` before approval |
| Approved photo doesn't appear | Visitor data is cached (`"use cache"`) | Call `revalidatePublicData([destinationSlug])` after the change, or wait out `cacheLife("minutes")` |
| Images point at the wrong host | `PHOTO_PUBLIC_BASE_URL` unset or wrong | Should be the CloudFront domain (Terraform output `photo_public_base_url`); local S3Mock bucket URL in dev |
| Two covers error (unique violation on `photos_one_cover_per_place`) | Cover set outside `setCoverPhoto` | Always use `setCoverPhoto`, which clears the old cover in the same transaction under a place lock |
| Sample photo missing | Commons thumbnail URL changed or was removed | Re-run `node web/scripts/fetch-sample-photos.mjs`, review the JSON, re-seed |

## Tests

- `web/src/lib/images/index.test.ts` — widths, no upscaling, EXIF rotation, GPS stripped, non-image rejected.
- `web/src/lib/photos/intake.test.ts` — rights required, validation, full request → PUT → confirm → process flow, idempotent processing, `upload_missing`, approval + single cover, pg-boss queue end to end. Needs Postgres and S3Mock from `compose.yaml`.
