# Photos — data flow

Visitors upload from the place page ("Add a photo", `web/src/app/[city]/[place]/AddPhoto.tsx`); staff upload and moderate from `/admin/places/<id>/photos` and review from `/admin/photos`. Both use the same client component (`PhotoUploader`) with their own server actions, which call `web/src/lib/photos/intake.ts`. `web/src/lib/photos/intake.test.ts` exercises the service end to end against Postgres and S3Mock.

Storage layout (`web/src/lib/storage/index.ts`):

| Prefix | Holds | Public? |
|---|---|---|
| `originals/<placeId>/<photoId>` | The uploaded file, as sent (may contain EXIF/GPS) | Never |
| `processed/<placeId>/<photoId>/<width>.webp` | Metadata-free variants written by processing | Never |
| `public/<placeId>/<photoId>/<width>.webp` | Copies of the variants of **approved** photos only | Yes, through CloudFront |

## 1. Upload (prepare → request → PUT → confirm)

### 1a. In the browser (`web/src/components/photos/`)

1. The person chooses a photo ("Choose a photo") or takes one ("Take a photo", `capture="environment"`).
2. `classifyFile`: JPEG/PNG/WebP → supported; HEIC/HEIF (by type, or by extension when the type is empty) → try to decode; anything else → "Please choose a JPEG, PNG or WebP photo."
3. `prepareImage`: refuse > 80 MB; decode with `createImageBitmap(..., { imageOrientation: "from-image" })` (falls back to `<img>`); a HEIC the browser can't decode → `heic_undecodable` message with iPhone instructions; scale the long edge to ≤ 2560 px; draw on white; encode JPEG q0.85. The untouched file is kept only when it is supported, needs no shrinking and is not bigger than the JPEG. Result > 15 MB → `too_large`.
4. Preview, optional caption (staff: also credit), rights tick. "Upload photo" is disabled until the tick.
5. Request → PUT (XHR, progress bar, aborted on unmount) → confirm, with stage text "Getting ready…", "Uploading…", "Finishing up…". Errors map to one message per code (`messages.ts`). If the PUT succeeded but confirm failed, a retry repeats only the confirm, unless the code says the stored object is unusable.
6. Success: visitors see "Thanks — it'll appear after review."; staff see "Uploaded. It's pending until you approve it below." and the page refreshes.

### 1b. Server actions

| Who | Request | Confirm | Before calling intake |
|---|---|---|---|
| Visitor | `requestPhotoUpload` in `web/src/app/[city]/[place]/photo-actions.ts` | `confirmPhotoUpload` | `parseUploadInput(raw, { allowCredit: false })` (credit and anything unknown dropped) → IP limit 10/hour → `ensureGuest()` (creates the guest row and httpOnly `wtg_guest` cookie if needed) → guest limit 10/hour → `rate_limited` when over |
| Staff | `requestStaffUpload` in `web/src/app/admin/(console)/places/[id]/photos/actions.ts` | `confirmStaffUpload` | `requireStaff()`; `parseUploadInput(raw, { allowCredit: true })`; the service checks `place.edit` |

Both return `{ ok: true, ... }` or `{ ok: false, code }`; `failure()` passes intake codes through and logs anything else as `unexpected` without leaking it.

### 1c. Intake service

```mermaid
sequenceDiagram
  participant B as Browser
  participant I as requestGuestPhotoUpload / requestStaffPhotoUpload
  participant DB as Postgres
  participant S3 as S3 (originals/)
  participant C as intake.confirmPhotoUploaded
  participant Q as pg-boss photo.process

  B->>I: placeId, contentType, sizeBytes, rightsConfirmed, caption?, credit?, sourceUrl?
  Note over I: submitter comes from the server: guest id from the guest session, or the staff actor from requireStaff()
  I->>I: rightsConfirmed === true? else rights_required
  I->>I: strict zod: uuid, jpeg/png/webp, 1..15 MB, caption ≤300, credit ≤200, http(s) sourceUrl ≤2000, any other key (e.g. submittedBy, staffId) → invalid
  I->>DB: place exists? else place_not_found
  I->>I: staff only: can(staff, "place.edit", { destinationId }) else forbidden
  I->>I: place rejected or merged → place_unavailable
  I->>DB: tx: insert photos (status pending, rights_confirmed_at now, storage_key originals/<placeId>/<photoId>, submitted_by_guest_id or submitted_by_staff_id) + audit photo.upload_requested
  I->>I: presign PUT (Content-Type + exact Content-Length signed, 10 min)
  I-->>B: photoId, uploadUrl, headers {Content-Type}
  B->>S3: PUT original with the same Content-Type
  B->>C: confirm(photoId, submitter)
  C->>DB: load photo, missing, or submitter is not the one who requested it → photo_not_found
  C->>S3: HEAD original
  alt missing
    C-->>B: upload_missing
  else empty, >15 MB, or wrong content type
    C->>S3: DELETE original
    C-->>B: upload_invalid
  else ok
    C->>Q: send {photoId}, singletonKey = photoId (skipped when JOBS_DISABLED=1)
  end
```

Notes:
- The DB row is created **before** the upload, so a request that is never confirmed leaves a pending row with no processed variants.
- The rights flag is checked separately from the zod schema so `"true"` or `undefined` are refused, not coerced.
- The submitter is never read from the request body. `requestGuestPhotoUpload(input, guestId)` takes the guest id from the server (it must be a UUID); `requestStaffPhotoUpload(input, staff)` takes the actor from `requireStaff()`. The internal `createPhotoUpload` is not exported.
- `confirmPhotoUploaded(photoId, submitter)` is owner-only: a guest must match `submitted_by_guest_id`, staff must match `submitted_by_staff_id`. Anyone else gets the same `photo_not_found` as for an unknown id, so the call can't be used to probe which photo ids exist.

## 2. Processing (background job)

```mermaid
sequenceDiagram
  participant W as pg-boss worker (inside Next server)
  participant P as intake.processPhoto
  participant S3 as S3
  participant Sh as lib/images.processImage
  participant DB as Postgres

  W->>P: job {photoId}
  P->>DB: load photo (return if deleted or rejected)
  P->>S3: GET originals/<placeId>/<photoId>
  P->>Sh: buffer
  Sh->>Sh: read real format from the bytes: JPEG, PNG or WebP only (else error), ≤ 40 MP
  Sh->>Sh: rotate by EXIF, strip all metadata (EXIF/GPS/ICC)
  Sh->>Sh: WebP q80 at 480/960/1600 (only widths ≤ source; tiny sources get one variant at own width)
  Sh->>Sh: ~16px WebP → data URL placeholder
  P->>S3: PUT processed/<placeId>/<photoId>/<w>.webp (private, no lock held)
  P->>DB: tx: SELECT photo FOR UPDATE (status as of now)
  alt deleted or rejected meanwhile
    P->>DB: write nothing, COMMIT
    P->>S3: after commit: delete the processed copies just written
  else approved (re-processing)
    P->>S3: copy each variant to public/<placeId>/<photoId>/<w>.webp (immutable cache, under the lock)
    P->>DB: variants = public keys, width, height, blurhash (= placeholder), processed_at
  else pending
    P->>DB: variants = processed keys, width, height, blurhash, processed_at
  end
```

- Processing never changes `status` and never makes a pending photo public. It is idempotent: re-running overwrites the same keys. Re-processing an approved photo republishes it, so it stays served.
- A photo rejected while its job waited in the queue is skipped (nothing is regenerated).
- A decision made **while** the job runs wins: the final write locks the row and uses the status at that moment, so a photo rejected or sent back to pending during a re-process is never republished (tested in `intake.test.ts`, "decision while a processing job is running").
- Staff can queue processing again from the place photos page ("Re-process", `reprocessPhoto` in `web/src/lib/photos/admin.ts`, audit `photo.reprocess`); not for rejected photos.
- Failures throw; pg-boss retries up to 5 times with exponential backoff (15 s base, max 600 s). Jobs expire after 300 s.
- Workers start from `web/src/instrumentation.ts` (Node runtime, not during build, not when `JOBS_DISABLED=1`), with batch size 1 and local concurrency 1 (image decoding is memory-hungry). `sharp.cache(false)` keeps decoded buffers out of memory after each job.

## 3. Approval, unpublish, rejection and cover

```mermaid
sequenceDiagram
  participant S as Staff (/admin/photos or /admin/places/[id]/photos)
  participant St as intake.setPhotoStatus
  participant Cv as intake.setCoverPhoto
  participant DB as Postgres
  participant S3 as S3

  S->>St: photoId, pending|approved|rejected, staff actor
  St->>DB: tx: SELECT photo FOR UPDATE (else photo_not_found)
  St->>St: can(actor, "photo.approve", { destinationId of the place }) else forbidden
  St->>St: no-op if status unchanged
  alt → approved
    St->>St: needs processed_at and variants, else not_processed
    St->>S3: copy processed/… → public/… (inside the locked transaction)
    St->>DB: variants = public keys
  else approved → pending
    St->>S3: make sure processed/… copies exist
    St->>DB: variants = processed keys, clear is_cover
  else → rejected
    St->>DB: variants = [], processed_at = null, clear is_cover
  end
  St->>DB: audit photo.status, COMMIT
  St->>S3: after commit: delete public/… (pending) or public/… + processed/… (rejected), original kept
  St->>St: revalidatePublicData([destination])
  S->>Cv: placeId, photoId, staff actor
  Cv->>DB: tx: lock place row (serialises cover changes), else place_not_found
  Cv->>Cv: can(actor, "photo.approve", { destinationId }) else forbidden
  Cv->>DB: photo must belong to place and be approved, else photo_not_found / not_approved
  Cv->>DB: clear other covers, set is_cover on this one + audit photo.set_cover
  Cv->>Cv: revalidatePublicData([destination])
```

- UI: "Photos to review" (`/admin/photos`) lists pending photos in the moderator's destinations, oldest first (max 100), with Approve (disabled until processed), Reject and a link to the place's photos page. The place photos page adds Back to pending, Set as cover (approved, not already cover), Re-process and a caption/credit/source-link form. Each button is its own server action (`web/src/app/admin/(console)/photos/actions.ts`), which first runs `requireCan("photo.approve", { destinationId of the photo })` (404 otherwise), then revalidates `/admin/photos` and the place photos page.
- Previews: `previewUrlFor` shows public keys and absolute URLs directly and gives private keys (`processed/`, `originals/`) a 10-minute presigned GET, so staff can see pending photos that CloudFront won't serve.
- The service checks permissions itself: callers pass the staff actor (`StaffActor`, e.g. from `requireStaff()`), and a scoped moderator can only act on photos of places in their destinations. A refused call changes nothing.
- Copies to `public/` happen while the photo row is locked, so two concurrent decisions can't publish and reject at once.
- Deletes run after commit and are best effort: a failed delete is logged (`[photos] failed to delete object of photo:` + error name) and does not undo the saved decision.
- Rejection keeps the original in `originals/` for audit and appeals.

## 4. Editing details (staff)

`savePhotoDetails` (server action) → `updatePhotoDetails(photoId, { caption ≤300, credit ≤200, sourceUrl "" or http(s) ≤2000 }, actor)`: needs `place.edit` or `photo.approve` for the destination (`forbidden` otherwise), updates the row, audits `photo.update_details` with before/after, and revalidates public data.

## 5. Display

```mermaid
sequenceDiagram
  participant V as Visitor
  participant Pg as [city]/[place] page
  participant D as lib/data (use cache)
  participant U as photos/url.photoSrc
  participant CF as CloudFront / Commons

  V->>Pg: open place
  Pg->>D: getPlace(city, slug)
  D->>D: approved photos of approved places in active destinations, cover first, then sort_order, created_at
  D->>U: photoSrc(row, 960)
  U-->>D: smallest variant ≥ 960 px (else largest), else storage_key; absolute URLs pass through
  Pg-->>V: strip of PhotoView images (or one category tile) + "Photo: <credit>" linked to source_url when credited
  V->>CF: GET image
```

Public data is cached with `"use cache"` and tags. `setPhotoStatus` and `setCoverPhoto` call `revalidatePublicData([destinationSlug])` (`web/src/lib/data/index.ts`) after commit, so a decision shows on the next visitor request. A photo processed again later (same keys) relies on `cacheLife("minutes")`.

## 6. Sample photos (dev data)

`node web/scripts/fetch-sample-photos.mjs` searches Wikimedia Commons per sample place slug (JPEG only, ≥800 px wide, skips maps/logos/flags), keeps up to 3, and writes `web/src/lib/data/sample-photos.json` (thumbnail URL, ratio, author, licence, file page). `web/scripts/seed.ts` inserts them as **approved** photos with `storage_key` = the absolute Commons URL, width 1000, first one as cover, `credit` = `author (licence)`, `source_url` = Commons file page. `publicPhotoUrl` returns absolute keys unchanged, so they are hotlinked, not copied to S3.


## 5. Batch upload and management (staff)

- **Upload:** `/admin/places/<id>/photos` uses `BatchPhotoUploader`: choose or drop up to 30 files, each prepared in the browser one at a time, then sent three at a time with `runUpload` (request -> PUT -> confirm). A failed file shows its error and Retry (a failed confirm after a good PUT repeats only the confirm). After confirm the row shows "Processing" while the browser polls `photoProgressAction` every 2 s; it ends as Published, Ready for review, or (after 3 min) "still processing".
- **Publish when ready:** request carries `publishWhenReady` -> `photos.approve_on_process = true` (permission checked) -> `processPhoto` writes the variants -> `publishWhenReady(photoId)` loads the uploader, calls `setPhotoStatus(approved)` (second permission check, publish, audit) -> `setCoverIfNone` for the first one of a place with no main photo.
- **Grid:** `ManagePhotos` lists photos in public order with a status chip, a "Main photo" star and a checkbox. The selection bar calls `batchPhotoStatusAction` (max 50, per-photo results). "Make main" calls `setCoverPhoto`; reordering (arrows or pointer drag) calls `reorderPhotosAction` once per move.
- **Worker note (dev):** pg-boss workers start in `instrumentation.ts` and keep the code they loaded; after changing `intake.ts`, restart the dev server (touching `next.config.ts` does it) or the job runs old code.
- **Editor:** the place edit page shows the main photo thumbnail (or "No main photo yet") linking to the photos page.
