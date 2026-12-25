# Moderation — business rules

## Place states

```mermaid
stateDiagram-v2
  [*] --> pending: createPlace (default)
  [*] --> approved: createPlace approve:true (staff only)
  pending --> approved: approvePlace
  pending --> rejected: rejectPlace (note required in admin)
  rejected --> pending: reopenPlace
  approved --> hidden: hidePlace (optional note)
  hidden --> approved: unhidePlace (or approvePlace)
  pending --> merged: mergePlaces (as source)
  approved --> merged: mergePlaces (as source)
  rejected --> merged: mergePlaces (as source)
  hidden --> merged: mergePlaces (as source)
  merged --> [*]
```

The admin offers per status: pending → Approve / Reject; approved → Hide; hidden → Unhide; rejected → Re-open; merged → nothing (`StatusActions.tsx`). Each opens a confirmation panel before submitting.

## Rules

**BR-1 Nothing is public until approved.**
Public reads return only `approved` places and `approved` photos in active destinations. New places default to `pending`; community suggestions are only `submissions` until approved; photos are always created `pending`, and their images are copied to the public storage prefix only on approval. Enforced: `web/src/lib/data/index.ts`, `createPlace`, `web/src/lib/submissions/service.ts`, `requestGuestPhotoUpload` / `requestStaffPhotoUpload`, `setPhotoStatus`. Why: core product promise (`docs/plans/mvp-build-plan.md` §1).

**BR-2 Only staff can approve on creation.**
`createPlace(..., { approve: true })` throws `PlaceValidationError` for non-staff actors and needs `place.approve` (plus `place.edit`) in the destination. Used by "create and approve" in the admin and by approving a community suggestion. Enforced: `web/src/lib/places/service.ts`.

**BR-3 Approval is idempotent and records first publication.**
Approving an approved place changes nothing and writes no audit; `published_at` is set once and kept. Merged places can't be approved; rejected places must be re-opened first. Enforced: `approvePlace`.

**BR-4 Only pending places can be rejected; rejection needs a note in the admin.**
Rejecting a rejected place is a no-op; any other state throws `InvalidPlaceStateError`. Published places are hidden or edited, not rejected. The admin action refuses a reject without a note ("Add a short note explaining the rejection."); the note is stored as `reason` in the audit entry. Enforced: `rejectPlace`, `placeStatusAction`.

**BR-5 Hide, unhide and re-open.**
Only approved places can be hidden (optional note → audit `reason`); a hidden place keeps its URL, photos and plan items but disappears from the public site. Only hidden places can be unhidden. Only rejected places can be re-opened (back to `pending`). All idempotent. Enforced: `hidePlace`, `unhidePlace`, `reopenPlace`.

**BR-6 Merge folds a duplicate into a survivor.**
Photos, identifiers and plan items move to the target; the source slug and any redirects to it now lead to the target; earlier merges into the source are repointed to the target; the source becomes `merged` with `merged_into_id`. Can't merge a place into itself, merge an already-merged source, merge into a `merged`/`rejected` target, or merge a published place into a target that isn't approved. Both rows are locked in a fixed order to avoid deadlocks. The admin's merge panel searches targets by name (not merged/rejected, within scope) and asks for confirmation. Enforced: `mergePlaces`, `MergePanel.tsx`.

**BR-7 The survivor keeps its cover.**
If the target already has a cover photo, moved photos lose `is_cover`; if it has none, the source's cover becomes the target's cover. Moved photos sort after the target's. Enforced: `mergePlaces`.

**BR-8 Matching suggests, humans decide.**
`findMatches` ranks candidates (identifier hit = same place; within 150 m + similar name ⇒ ≥ 0.85; reported if score ≥ 0.35) and never merges by itself. `merged` and `rejected` places are never suggested. Enforced: `web/src/lib/places/matches.ts`, `web/src/lib/identity/match.ts`.

**BR-9 One cover photo per place, and only approved photos qualify.**
Partial unique index `photos_one_cover_per_place`; `setCoverPhoto` rejects non-approved photos (`not_approved`) and serialises on the place row; un-approving a photo clears its cover flag. Enforced: `web/src/lib/photos/intake.ts`, `web/src/db/schema.ts`.

**BR-10 Every decision is audited in the same transaction.**

| Action | Entity | before → after |
|---|---|---|
| `place.create` | place | — → snapshot + identifiers |
| `place.update` | place | changed fields only |
| `place.approve` | place | `{ status }` → `{ status: "approved" }` |
| `place.reject` | place | `{ status: "pending" }` → `{ status: "rejected", reason }` |
| `place.hide` | place | `{ status: "approved" }` → `{ status: "hidden", reason }` |
| `place.unhide` | place | `{ status: "hidden" }` → `{ status: "approved" }` |
| `place.reopen` | place | `{ status: "rejected" }` → `{ status: "pending" }` |
| `place.merge` | place (source) | `{ status, slug }` → `{ status: "merged", mergedIntoId, moved: { photos, identifiers, planItems } }` |
| `submission.create` | submission | — → `{ kind, placeId }` (actor guest) |
| `submission.approve` / `.reject` / `.merge` | submission | `{ status }` → `{ status, kind, placeId, note, … }` |
| `photo.upload_requested` | photo | — → `{ placeId, contentType, sizeBytes }` |
| `photo.status` | photo | `{ status, isCover }` → `{ status }` |
| `photo.set_cover` | photo | `{ wasCover }` → `{ placeId }` |
| `photo.reprocess` | photo | re-queued processing |

The place detail page (`/admin/places/[id]`) shows the last 50 audit entries for the place with the staff member's name.

**BR-11 Permission checks live in the services.**
The place service takes a `StaffActor` and calls `can()` itself (`authorize()` → `PlacePermissionError`): `place.edit` for create/update, `place.approve` for approve/reject/hide/unhide/reopen/merge (merge checks both destinations). The photo service checks `photo.approve` (`PhotoIntakeError("forbidden")`). The review service checks `submission.review` for the submission's destination and maps a `PlacePermissionError` from the place service to `SubmissionForbiddenError`. Admin pages/actions still call `requireCan(...)` first for a clean error; scoped checks fail closed without a `destinationId`; list pages use `requireCanAnywhere` and filter rows by scope.

**BR-12 Public pages refresh when visibility changes.**
`approvePlace`, `hidePlace`, `unhidePlace`, `mergePlaces`, approved `createPlace`, edits to approved places, `setPhotoStatus` and `setCoverPhoto` call `revalidatePublicData(destination slugs)` after commit.

**BR-13 A submission is decided once.**
Every decision locks the submission row (`FOR UPDATE`) and refuses anything not `pending` ("This was already …"); a second reviewer waits, then sees it decided. Rejecting needs a 1–500 character note (`decision_note`). Enforced: `lockForReview`, `rejectSubmission` in `web/src/lib/submissions/review.ts`.

**BR-14 Queue decisions per kind.**
- **New place → approve:** `createPlace` as approved, with the staff member's edits (name, category, area, address, pin, phone, website, hours, description, tip) winning over the visitor's; links become identifiers; `is_community_pick = true` for community suggestions.
- **New place → merge:** into a candidate (not merged/rejected, in scope): fills the target's empty description/area/address, adds the links as identifiers (skipping any another place owns); submission `merged`, `place_id` = target.
- **Edit → approve:** each proposed field (and the pin) can be unticked or adjusted; only ticked fields are applied with `updatePlace`. Nothing ticked → "There is nothing to apply. Reject it instead."
- **Report → mark handled:** optionally "Also hide this place from the site" (`hidePlace`, reason `Report: <reason>`). "Dismiss" is a reject with a note.

**BR-15 Photos are reviewed on their own page.**
`/admin/photos` lists pending photos (oldest first, up to 100, filtered to the reviewer's destinations) with presigned previews; approving needs processed variants. Staff can also manage a place's photos at `/admin/places/[id]/photos` (upload, caption/credit/source, cover, status, re-process). `processPhoto` decides under a row lock: it publishes only if the photo is still approved and writes nothing for a photo rejected meanwhile.

## Edge cases

- **Rejected places must be re-opened before approval** (`approvePlace` throws for `rejected`); `hidden` → `approved` works through `unhidePlace` (or `approvePlace`).
- **Merging into a pending target** is allowed only when the source isn't published, so a live URL never redirects to a non-public page.
- **Merged places can't be edited** (`updatePlace` throws, "edit the survivor").
- **Identifiers always move on merge**: `(kind, value)` is globally unique, so they can't collide with the target's.
- **Photo decisions need a processed photo:** approving before processing finishes fails with `not_processed`.
- **Rejecting a photo deletes its processed and public copies** but keeps the original (audit, appeals); approved → pending unpublishes it. A rejected photo can't be re-processed until moved back to pending.
- **Approving a suggestion whose link another place already owns** fails with `DuplicateIdentifierError`; the queue tells staff to merge instead.

## Known gaps

- **Queue approval isn't fully atomic with the place change:** the place service commits in its own transactions while the submission row stays locked; if recording the decision fails afterwards, the place change stands and the submission stays pending.
- Staff-created pending places and photos are not `submissions`; they are reviewed on `/admin/places?status=pending` and `/admin/photos` (linked from the queue with counts), not in the queue tabs.
- The rejection note is kept only in the audit log (`after.reason`), not on the place row.

## Open questions

- Should imports (M7) appear as a fourth queue tab or under New places?
