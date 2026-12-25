# Photos — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Browser PUT fails with a CORS error in production | Bucket CORS doesn't list the page's origin | `aws_s3_bucket_cors_configuration.photos` in `infra/s3_cloudfront.tf`; add the host to `extra_cors_origins` |
| Browser PUT returns 403 `SignatureDoesNotMatch` on S3 but worked locally | Browser sent a different `Content-Type` or body length than was signed. S3Mock doesn't enforce signed headers, real S3 does | Send exactly `headers` from the upload request and the same file whose size was declared |
| `invalid` on upload request | Schema failed, including any extra key in the body (`submittedBy`, `staffId`, ...: the schema is strict) | Send only the listed fields; the submitter comes from the server session |
| `forbidden` | Staff upload without `place.edit`, or approve/reject/cover without `photo.approve`, for the place's destination (scoped moderator outside their destinations) | Check the actor's role, status and `staff_scopes` |
| `place_unavailable` | The place is rejected or merged | Upload to the surviving place |
| `photo_not_found` on confirm though the photo exists | Confirm called by someone other than the submitter (deliberately the same error as unknown ids) | Confirm with the same guest session / staff member that requested the upload |
| `not_processed` on approve | Processing hasn't finished (no `processed_at` / variants) | Wait for the job, or press Re-process on `/admin/places/<id>/photos` |
| Upload fails asking for a checksum header | Checksum settings changed on the S3 client | Keep `requestChecksumCalculation: "WHEN_REQUIRED"` in `web/src/lib/storage/index.ts` |
| `upload_missing` on confirm | PUT never reached the bucket, or URL expired (10 min) | Request a new upload |
| `upload_invalid` on confirm | Object empty, > 15 MB, or not jpeg/png/webp (object is deleted) | Re-upload a supported file; the uploader converts HEIC in the browser when it can |
| "This browser can't open iPhone (HEIC) photos" | The browser can't decode HEIC (common outside Safari) | Expected: on the iPhone choose Settings > Camera > Formats > Most Compatible, or share the photo as JPEG |
| "You've sent a lot of photos recently" (`rate_limited`) | Over 10 upload requests in an hour from this guest or this IP (shared Wi-Fi counts together) | Wait; counters are in memory and reset on restart |
| "Something went wrong on our side" (`unexpected`) | A non-intake error in a server action | Server logs: `[photos] unexpected error:` + error name |
| Staff preview shows "No preview available" or a broken image | Presigned GET failed or expired (10 min), or the object is missing | Reload the page; check the key exists in S3 |
| Approve button is disabled | Photo not processed yet ("Still processing…" tooltip) | Wait for the job, or use Re-process on the place photos page |
| Admin photo page returns 404 | Staff member lacks `place.edit`/`photo.approve` for that destination (same 404 as an unknown id) | Check role, status and `staff_scopes` |
| Photo stays without variants (`processed_at` null) | Workers not running (`JOBS_DISABLED=1`, build phase, edge runtime), job failed all retries, or job expired | Look for `[jobs] failed to start workers` / `[jobs] pg-boss error` in server logs; inspect the `pgboss` schema (job state for queue `photo.process`); press Re-process on the place photos page (or call `enqueuePhotoProcessing(photoId)`) |
| Job fails with a sharp error or `Unsupported image format` | Corrupt image (`failOn: "error"`), > 40 MP input, or the bytes are not really JPEG/PNG/WebP | Expected; reject the photo |
| Approved photo shows a broken image | Its `variants` point at keys missing from `public/` (e.g. a public copy deleted by hand) | `select variants from photos where id = …`; move it to pending and approve again, which re-copies from `processed/` |
| Approved photo doesn't appear | Visitor data is cached (`"use cache"`); status changes made outside `setPhotoStatus` (SQL) are not revalidated | Change status through the service, or wait out `cacheLife("minutes")` |
| Rejected or unpublished photo's image still loads | A delete after commit failed (logged as `[photos] failed to delete object of photo:`), or a CDN cache still holds it | Delete the leftover `public/…` object; invalidate the path in CloudFront if needed |
| Images point at the wrong host | `PHOTO_PUBLIC_BASE_URL` unset or wrong | Should be the CloudFront domain (Terraform output `photo_public_base_url`); local S3Mock bucket URL in dev |
| Two covers error (unique violation on `photos_one_cover_per_place`) | Cover set outside `setCoverPhoto` | Always use `setCoverPhoto`, which clears the old cover in the same transaction under a place lock |
| Sample photo missing | Commons thumbnail URL changed or was removed | Re-run `node web/scripts/fetch-sample-photos.mjs`, review the JSON, re-seed |

## Tests

- `web/src/lib/images/index.test.ts` — widths, no upscaling, EXIF rotation, GPS stripped, JPEG/PNG/WebP only, pixel limit, non-image rejected.
- `web/src/lib/photos/intake.test.ts` — rights required, validation, submitter never taken from the body, staff scope on upload, full request → PUT → confirm → process flow (stays pending, private variants), owner-only confirm, `upload_missing`, approval + single cover, `not_processed`, reject cleanup (keeps the original), unpublish, re-processing an approved photo, decisions made while a processing job runs (reject / back to pending are not overwritten), moderation permissions, place status, pg-boss queue end to end. Needs Postgres and S3Mock from `compose.yaml`.
- `web/src/lib/photos/admin.test.ts` — pending list scoped and oldest first, place list with submitter and processed state, detail edits (audit, bad links, scope), re-process permissions, `destinationIdOfPhoto`.
- `web/src/lib/photos/result.test.ts` — `parseUploadInput` keeps only known fields and drops visitor credit; `failure` hides unexpected errors.
- `web/src/components/photos/prepare-image.test.ts` — `fitWithin`, `classifyFile` (HEIC by type or extension), one message per error code.
- `web/src/lib/rate-limit.test.ts` — sliding window, independent keys, eviction, `clientIp`.
