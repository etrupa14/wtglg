# Photos — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (visitor) | Views approved photos; uploads photos with "Add a photo" on the place page (they go to review) and confirms only their own uploads | Approved photos of approved places in active destinations, with credit and source link; after uploading, "Thanks — it'll appear after review." | Never sees pending/rejected photos (they are never copied to `public/`). Caption only (no credit or source link). 10 uploads/hour per guest and per IP. The guest id comes from `ensureGuest()` (httpOnly `wtg_guest` cookie, see [guest-sessions](../guest-sessions/README.md)) |
| Moderator | Uploads with credit (`place.edit`); approves/rejects/unpublishes, sets cover and re-processes (`photo.approve`); edits caption/credit/source link (either permission) | "Photos" in the admin nav → `/admin/photos` (pending photos in their destinations, with presigned previews); "Photos (n)" on a place → `/admin/places/<id>/photos` (all statuses) | Destination-scoped; empty scope = all destinations. A place outside their scope gives 404 |
| Admin | Same as moderator, never scope-limited | Same, for every destination | — |
| System (pg-boss worker) | Processes originals into private variants | — | Never changes status; publishes only photos that are approved at the moment of its final (locked) write |

## Permission gates

- `photo.approve` in `web/src/lib/permissions.ts`: roles admin + moderator, `scoped: true`. Only `active` staff pass `can()`.
- `setPhotoStatus` / `setCoverPhoto` take the staff actor (`StaffActor`) and call `can(actor, "photo.approve", { destinationId })` themselves with the place's destination; refused calls throw `PhotoIntakeError("forbidden")` and change nothing.
- `requestStaffPhotoUpload(input, staff)` checks `can(staff, "place.edit", { destinationId })` (`forbidden` otherwise). `requestGuestPhotoUpload(input, guestId)` has no permission check beyond the server-side guest id.
- `confirmPhotoUploaded(photoId, submitter)` is owner-only: anyone but the submitter gets `photo_not_found`.
- `updatePhotoDetails` needs `place.edit` or `photo.approve`; `reprocessPhoto` needs `photo.approve`. Admin pages and server actions check the same permission before doing any work (`requireCanAnywhere` / `requireCan`), and the services check again.
- Every upload, whoever makes it, needs the rights confirmation and starts pending — staff uploads are not auto-approved (both request functions always insert `status: "pending"`).

## Role-based UI differences

| Surface | Visitor | Staff with `place.edit` | Staff with `photo.approve` |
|---|---|---|---|
| Place page strip + "Add a photo" | ✅ (caption only) | ✅ (same as a visitor) | ✅ |
| "Photos" nav item, `/admin/photos` | — | only with `photo.approve` | ✅ |
| `/admin/places/<id>/photos` | — | ✅ view, upload with credit, edit details | ✅ view, decide, cover, re-process, edit details |
| Upload section on the place photos page | — | ✅ | hidden without `place.edit` |
| Decision buttons | — | shown, but the action returns 404 without `photo.approve` | ✅ |

Today both permissions belong to admin and moderator (`STAFF` in `web/src/lib/permissions.ts`), so every active staff member in scope sees all of the above; the split only matters if a role gets one permission without the other.
