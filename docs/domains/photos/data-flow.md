# Photos — data flow

No HTTP route or UI calls the intake service yet; the flows below are what `web/src/lib/photos/intake.ts` provides and what `web/src/lib/photos/intake.test.ts` exercises end to end against Postgres and S3Mock.

## 1. Upload (request → PUT → confirm)

```mermaid
sequenceDiagram
  participant B as Browser
  participant I as intake.requestPhotoUpload
  participant DB as Postgres
  participant S3 as S3 (originals/)
  participant C as intake.confirmPhotoUploaded
  participant Q as pg-boss photo.process

  B->>I: placeId, contentType, sizeBytes, rightsConfirmed, caption?, credit?, sourceUrl?, submittedBy
  I->>I: rightsConfirmed === true? else rights_required
  I->>I: zod: uuid, jpeg/png/webp, 1..15 MB, caption ≤300, credit ≤200, http(s) sourceUrl ≤2000
  I->>DB: place exists? else place_not_found
  I->>DB: tx: insert photos (status pending, rights_confirmed_at now, storage_key originals/<placeId>/<photoId>) + audit photo.upload_requested
  I->>I: presign PUT (Content-Type + exact Content-Length signed, 10 min)
  I-->>B: photoId, uploadUrl, headers {Content-Type}
  B->>S3: PUT original with the same Content-Type
  B->>C: confirm(photoId)
  C->>DB: load photo, else photo_not_found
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

## 2. Processing (background job)

```mermaid
sequenceDiagram
  participant W as pg-boss worker (inside Next server)
  participant P as intake.processPhoto
  participant S3 as S3
  participant Sh as lib/images.processImage
  participant DB as Postgres

  W->>P: job {photoId}
  P->>DB: load photo (return if deleted)
  P->>S3: GET originals/<placeId>/<photoId>
  P->>Sh: buffer
  Sh->>Sh: rotate by EXIF, strip all metadata (EXIF/GPS/ICC)
  Sh->>Sh: WebP q80 at 480/960/1600 (only widths ≤ source; tiny sources get one variant at own width)
  Sh->>Sh: ~16px WebP → data URL placeholder
  P->>S3: PUT public/<placeId>/<photoId>/<w>.webp (Cache-Control immutable, 1 year)
  P->>DB: update variants, width, height, blurhash (= placeholder), processed_at
```

- Processing never changes `status`. It is idempotent: re-running overwrites the same keys.
- Failures throw; pg-boss retries up to 5 times with exponential backoff (15 s base, max 600 s). Jobs expire after 300 s.
- Workers start from `web/src/instrumentation.ts` (Node runtime, not during build, not when `JOBS_DISABLED=1`), with batch size 1 and local concurrency 2.

## 3. Approval and cover

```mermaid
sequenceDiagram
  participant S as Staff (UI not built)
  participant St as intake.setPhotoStatus
  participant Cv as intake.setCoverPhoto
  participant DB as Postgres

  S->>St: photoId, pending|approved|rejected, {staffId}
  St->>DB: tx: SELECT … FOR UPDATE; no-op if unchanged
  St->>DB: update status (leaving approved also clears is_cover) + audit photo.status
  S->>Cv: placeId, photoId, {staffId}
  Cv->>DB: tx: lock place row (serialises cover changes)
  Cv->>DB: photo must belong to place and be approved, else photo_not_found / not_approved
  Cv->>DB: clear other covers, set is_cover on this one + audit photo.set_cover
```

Callers are responsible for checking `can(staff, "photo.approve", { destinationId })` before calling these; the service does not.

## 4. Display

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
  Pg-->>V: strip of PhotoView images + "Photo: <credit>" linked to source_url
  V->>CF: GET image
```

Public data is cached with `"use cache"` and tags; after approving a photo the caller must call `revalidatePublicData([destinationSlug])` (`web/src/lib/data/index.ts`) or wait for `cacheLife("minutes")`.

## 5. Sample photos (dev data)

`node web/scripts/fetch-sample-photos.mjs` searches Wikimedia Commons per sample place slug (JPEG only, ≥800 px wide, skips maps/logos/flags), keeps up to 3, and writes `web/src/lib/data/sample-photos.json` (thumbnail URL, ratio, author, licence, file page). `web/scripts/seed.ts` inserts them as **approved** photos with `storage_key` = the absolute Commons URL, width 1000, first one as cover, `credit` = `author (licence)`, `source_url` = Commons file page. `publicPhotoUrl` returns absolute keys unchanged, so they are hotlinked, not copied to S3.
