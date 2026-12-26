# Photos

> Photos sell a place. Anyone — a visitor with no account ("Add a photo" on the place page) or staff (the place's photos page in the admin) — can upload a photo of a place, but only after ticking that they took it or have the owner's permission. The browser shrinks the photo (and turns iPhone HEIC into JPEG where it can) before sending it. Every upload starts **pending**, is stripped of location metadata and resized into fast WebP variants, and appears publicly only after the admin or a moderator approves it on the "Photos to review" page. Each place can have one cover photo, and every public photo with a credit shows it.

## Status

| Ticket | Description | Status |
|---|---|---|
| _(no ticket)_ M4 | Backend core: guest and staff upload requests, rights check, owner-only confirm, HEAD re-check, sharp processing into private variants, `photo.process` queue, approve (publish) / back to pending (unpublish) / reject (delete copies), one cover per place, permission checks inside the service | ✅ Live |
| _(no ticket)_ M4 | Processing race fix: the final write of `processPhoto` locks the row and publishes only if the photo is still approved | ✅ Live |
| _(no ticket)_ M4 | Staff photos page per place (`/admin/places/<id>/photos`): upload with credit, edit caption/credit/source link, approve/reject/back to pending, set cover, re-process, presigned previews of private images | ✅ Live |
| _(no ticket)_ | Batch upload (30 files, 3 at a time), "Publish when ready", batch approve/reject/hide, main photo (auto for the first), reorder, main photo on the place editor and in share previews | ✅ Live |
| _(no ticket)_ M4 | "Photos to review" page (`/admin/photos`): pending photos oldest first, scoped to the moderator's destinations | ✅ Live |
| _(no ticket)_ M4/M6 | Guest "Add a photo" on the place page: rights tick, client-side HEIC→JPEG and downscale, 10 uploads/hour per guest and per IP | ✅ Live |
| _(no ticket)_ M4 | Public photo strip with credits on the place page | ✅ Live |
| _(no ticket)_ | Sample photos from Wikimedia Commons, hotlinked with attribution | ✅ Live (sample data) |
| _(no ticket)_ | Photos as `submissions` rows in the unified queue | ❌ Not implemented (photos have their own review page; the queue shows a count and links to it) |
| _(no ticket)_ | Blur-up placeholder in the UI (stored, not yet rendered) | ❌ Not implemented |
| _(no ticket)_ | Server-side HEIC decoding | ❌ Not implemented (sharp prebuilt binaries can't decode HEIC; the browser converts where it can) |
| _(no ticket)_ | Cleanup of abandoned (requested, never confirmed) uploads | ❌ Not implemented |
| _(backlog 2026-12-25)_ | Photo collage place cards | 📋 Planned |
| _(no ticket)_ 2026-12-26 | Photo source: `photos.source` (facebook, instagram, threads, website, own_photo "We took it", owner_sent "Owner sent it"; null for community/older photos), migration `0015_photo_source.sql` with backfill. "Where's this from?" chips in the staff uploader (one choice per batch, remembered in the browser, per-photo override under "Caption & source"), "Link to the post", auto-credit, the checklist tick for social/website photos (checked on the server too), source edit in the photo Details form. The SEO photo rule is built around it (see [Photo source](#photo-source)) | ✅ Live (tests) |

## Photo source

Staff download the business's own shots from its socials or website and upload them by hand, so every staff upload says where it came from (`web/src/lib/photos/source.ts`, `web/src/components/photos/SourcePicker.tsx`).

| Source | Chip | Auto-credit (when the credit is empty) | Checklist tick | Used for search (JSON-LD, share card, score photo factors) |
|---|---|---|---|---|
| `facebook` | Facebook | "{Place} on Facebook" | Required | Only with a `business_consent` grant |
| `instagram` | Instagram | "{Place} on Instagram" | Required | Only with a `business_consent` grant |
| `threads` | Threads | "{Place} on Threads" | Required | Only with a `business_consent` grant |
| `website` | Website | "{Place} website" | Required | Only with a `business_consent` grant |
| `own_photo` | We took it | "wtggrlg" | — | Yes |
| `owner_sent` | Owner sent it | "{Place}" | — | Yes (business uploads from the preview link get this source) |
| null | (community / older uploads) | — | — | Old rule: a grant (`business_consent`, `own_photo`, `licensed`), or a staff upload with no credit and no source link |

- The place page, city cards, `/near` and "What's next" still show **every** approved photo with its credit; the credit links to `source_url` when set: "Photo: Yohannes Cafe on Instagram ↗".
- When the owner OKs photos on an "Ask the business" link, they get `business_consent` (existing grant flow) and upgrade to "used for search" automatically; the answer queues `seo.refresh`.
- **Checklist** (shown when a social or website source is picked, one tick per batch): take the business's own shots (food, room, counter); skip watermarked photos, photographer or blogger credits ("📸 @someone"), stock images, posters with other brands, and close-up faces of customers or kids. "I checked this" is sent as `checklistConfirmed`; without it the server refuses with `checklist_required`.
- **Backfill (0015):** credit "Facebook Page" (any case/spaces) → `facebook`; staff upload with no credit and no source link → `own_photo`; the rest stays null. Only `source` is written.
- **Editing later:** the Details form (place photos page, `/admin/photos`) has the same chips; switching to a social/website source needs the tick; an empty credit, or the old automatic credit, follows the new source. Audit `photo.update_details` (with `source`) plus `photo.update_source` when it changed; queues `seo.refresh`.

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | Upload UI (browser-side resize/convert), server actions, intake and staff services, image processing, pg-boss worker (inside the Node server), staff photo pages, public rendering |
| Amazon S3 / S3Mock | Private originals (`originals/`), private processed variants (`processed/`), public copies of approved photos' variants (`public/`) |
| CloudFront | Serves `public/*` only, so only approved photos are reachable |
| Postgres | `photos` rows, pg-boss queue (`pgboss` schema), audit log |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — upload, processing, approval, display
- [Roles](./roles.md) — who can upload, approve and see what
- [Business rules](./business-rules.md) — rules, edge cases, decisions
- [Configuration](./configuration.md) — env vars, limits, queue settings
- [Troubleshooting](./troubleshooting.md) — failure modes and debugging

## Related domains

- [moderation](../moderation/README.md) — the review queue shows the pending-photo count and links to `/admin/photos`
- [community-submissions](../community-submissions/README.md) — guest contributions; photos use their own intake, not `submissions`
- [guest-sessions](../guest-sessions/README.md) — guest uploads are attributed through `ensureGuest()` (httpOnly `wtg_guest` cookie)
- [places](../places/README.md) — every photo belongs to one place; deleting a place cascades its photos; merging moves them to the surviving place (its cover wins)
- [discovery](../discovery/README.md) — place cards and the place page render approved photos
- [staff-access](../staff-access/README.md) — `photo.approve` and `place.edit` permissions (checked inside the photo service)
