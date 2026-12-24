# Photos — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | Upload is refused unless the uploader ticks "I took this photo, or I have the owner's permission to share it". The value must be literally `true`. | `requestPhotoUpload` in `web/src/lib/photos/intake.ts` (`rights_required`) | Photo rights decision, `docs/plans/mvp-build-plan.md` ("Photo rights") |
| BR-2 | Every photo starts `pending`, including staff uploads; only `approved` photos are public. | `requestPhotoUpload`; public filter in `queryPublicPlaces` (`web/src/lib/data/index.ts`) | Nothing reaches the public without approval (plan) |
| BR-3 | Accepted types: JPEG, PNG, WebP. HEIC is not accepted. | `ALLOWED_IMAGE_TYPES` in `web/src/lib/storage/index.ts`, zod in intake, HEAD re-check | sharp's prebuilt binaries can't decode HEIC |
| BR-4 | Max upload size 15 MB. Declared size is validated, signed into the presigned PUT as exact `Content-Length`, and re-checked by HEAD after upload; an invalid object is deleted. | `MAX_UPLOAD_BYTES`, `createUploadUrl`, `confirmPhotoUploaded` | Mobile uploads; don't trust the client |
| BR-5 | Presigned upload URLs expire after 10 minutes. | `UPLOAD_URL_EXPIRY_SECONDS` in `web/src/lib/storage/index.ts` | — |
| BR-6 | Originals live at `originals/<placeId>/<photoId>` and are never public; processed variants live at `public/<placeId>/<photoId>/<width>.webp`. | `originalKey` / `variantKey`; bucket policy in `infra/s3_cloudfront.tf` | CloudFront can read `public/*` only |
| BR-7 | Processed images are auto-rotated by EXIF and stripped of all metadata, including GPS. | `processImage` in `web/src/lib/images/index.ts`; tested in `index.test.ts` and `intake.test.ts` | Privacy: phone photos carry location |
| BR-8 | Variants are WebP q80 at 480, 960 and 1600 px wide, never upscaled; a source narrower than 480 px gets one variant at its own width. | `VARIANT_WIDTHS`, `processImage` | Fast mobile loading |
| BR-9 | Inputs over 100 megapixels are rejected by sharp. | `MAX_PIXELS` in `web/src/lib/images/index.ts` | Decompression-bomb protection |
| BR-10 | A ~16 px WebP data URL is stored as the blur-up placeholder in the `blurhash` column (it is not a BlurHash string). | `processPhoto` | Naming kept from the plan; not rendered yet |
| BR-11 | Processing is a background job on queue `photo.process`: 5 retries, exponential backoff 15 s → max 600 s, 300 s expiry, deduped per photo while queued (`singletonKey`). | `web/src/lib/jobs/index.ts` | — |
| BR-12 | Processing never changes approval status, and is safe to re-run. | `processPhoto` | — |
| BR-13 | At most one cover per place, and only an approved photo can be the cover. | Partial unique index `photos_one_cover_per_place` (`web/drizzle/0002_one_cover_per_place.sql`); `setCoverPhoto` (`not_approved`) | Cover is the first photo shown |
| BR-14 | Moving a photo out of `approved` (to pending or rejected) clears its cover flag. | `setPhotoStatus` | Prevents an unapproved cover |
| BR-15 | Status and cover changes are audited (`photo.upload_requested`, `photo.status`, `photo.set_cover`) with before/after. | `writeAudit` calls in intake | Audit trail (moderation) |
| BR-16 | Public order: cover first, then `sort_order`, then `created_at`. Places with at least one real photo sort ahead of places without. | `queryPublicPlaces` | "The list sells with pictures" |
| BR-17 | Every displayed photo shows "Photo: <credit>", linked to `source_url` when set. | `web/src/app/[city]/[place]/page.tsx` | Attribution (plan; Commons licences) |
| BR-18 | `source_url` must be http(s), ≤2000 chars; caption ≤300, credit ≤200. | zod `requestSchema` | Blocks `javascript:` links |
| BR-19 | Images are displayed at the smallest variant ≥ requested width (960 for the strip), else the largest; with no variants, the original key; absolute URLs (Commons samples) are used as-is. | `photoSrc` / `publicPhotoUrl` in `web/src/lib/photos/url.ts` | — |
| BR-20 | Photos copied from social posts need the owner's permission noted before publishing; the record stores credit and source URL. | Not enforced in code (no import flow yet) | Plan ("Photo rights", "Social sources") |

## Edge cases

- **Approved before processed:** `setPhotoStatus` does not require `processed_at`. An approved photo with no variants falls back to its `originals/…` key, which CloudFront refuses (403) → broken image on the public page.
- **Rejected photos keep their files:** rejection doesn't delete the original or the `public/` variants; variant URLs stay reachable through CloudFront if someone has them.
- **Abandoned uploads:** a requested-but-never-confirmed upload leaves a pending row without variants (and possibly an unconfirmed original). Nothing cleans these up.
- **Confirm has no ownership check:** anyone holding a `photoId` can call `confirmPhotoUploaded`; it only enqueues processing (deduped), so the impact is limited.
- **Pending places accept photos:** `requestPhotoUpload` checks only that the place exists, not its status — useful for new-place submissions, but photos of rejected/merged places can still be requested.
- **No `rights_confirmed_by` column:** the plan lists one; the code records `rights_confirmed_at` and infers the confirmer from `submitted_by_guest_id` / `submitted_by_staff_id`.
- **Empty credit:** the strip still prints "Photo: " with nothing after it.
- **Place with no approved photos:** the place page renders an empty strip (no placeholder figure); cards fall back to the tinted category placeholder.
- **Guest uploads:** `submitted_by_guest_id` has an FK to `guests`; there is no server guest session yet, so a guest upload can't be attributed until M5/M6.
- **Local vs prod signing:** S3Mock ignores the signed `Content-Type`/`Content-Length`, so a mismatched browser PUT succeeds locally but fails with 403 on real S3.

## Open questions

- Should approval require `processed_at` (or should the approval UI hide unprocessed photos)?
- Should rejection delete or move the stored objects?
- Do photos go through a `submissions` row (kind `photo`) in the unified moderation queue, or is the `photos.status` column the queue? Intake currently creates no submission.
- Cleanup job for abandoned pending uploads?
- Collage cards (UI backlog 2026-12-25) will need more than one photo per card — confirm variant width choice for thumbnails.
