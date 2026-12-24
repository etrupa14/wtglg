# Moderation — business rules

## Place states

```mermaid
stateDiagram-v2
  [*] --> pending: createPlace (default)
  [*] --> approved: createPlace approve:true (staff only)
  pending --> approved: approvePlace
  pending --> rejected: rejectPlace
  rejected --> approved: approvePlace
  hidden --> approved: approvePlace
  pending --> merged: mergePlaces (as source)
  approved --> merged: mergePlaces (as source)
  rejected --> merged: mergePlaces (as source)
  hidden --> merged: mergePlaces (as source)
  merged --> [*]
```

`hidden` exists in the enum but no service sets it yet.

## Rules

**BR-1 Nothing is public until approved.**
Public reads return only `approved` places and `approved` photos in active destinations. New places default to `pending`; photos are always created `pending`. Enforced: `web/src/lib/data/index.ts`, `createPlace`, `requestPhotoUpload`. Why: core product promise (`docs/plans/mvp-build-plan.md` §1).

**BR-2 Only staff can approve on creation.**
`createPlace(..., { approve: true })` throws `PlaceValidationError` for non-staff actors. Enforced: `web/src/lib/places/service.ts`.

**BR-3 Approval is idempotent and records first publication.**
Approving an approved place changes nothing and writes no audit; `published_at` is set once and kept. Merged places can't be approved. Enforced: `approvePlace`.

**BR-4 Only pending places can be rejected.**
Rejecting a rejected place is a no-op; any other state throws `InvalidPlaceStateError`. Published places are to be hidden or edited, not rejected. Enforced: `rejectPlace`.

**BR-5 Merge folds a duplicate into a survivor.**
Photos, identifiers and plan items move to the target; the source slug and any redirects to it now lead to the target; earlier merges into the source are repointed to the target; the source becomes `merged` with `merged_into_id`. Can't merge a place into itself, merge an already-merged source, or merge into a `merged`/`rejected` target. Both rows are locked in a fixed order to avoid deadlocks. Enforced: `mergePlaces`.

**BR-6 The survivor keeps its cover.**
If the target already has a cover photo, moved photos lose `is_cover`; if it has none, the source's cover becomes the target's cover. Moved photos sort after the target's. Enforced: `mergePlaces`.

**BR-7 Matching suggests, humans decide.**
`findMatches` ranks candidates (identifier hit = same place; within 150 m + similar name ⇒ ≥ 0.85; reported if score ≥ 0.35) and never merges by itself. `merged` and `rejected` places are never suggested. Enforced: `web/src/lib/places/matches.ts`, `web/src/lib/identity/match.ts`.

**BR-8 One cover photo per place, and only approved photos qualify.**
Partial unique index `photos_one_cover_per_place`; `setCoverPhoto` rejects non-approved photos (`not_approved`) and serialises on the place row; un-approving a photo clears its cover flag. Enforced: `web/src/lib/photos/intake.ts`, `web/src/db/schema.ts`.

**BR-9 Every decision is audited in the same transaction.**

| Action | Entity | before → after |
|---|---|---|
| `place.create` | place | — → snapshot + identifiers |
| `place.update` | place | changed fields only |
| `place.approve` | place | `{ status }` → `{ status: "approved" }` |
| `place.reject` | place | `{ status: "pending" }` → `{ status: "rejected", reason }` |
| `place.merge` | place (source) | `{ status, slug }` → `{ status: "merged", mergedIntoId, moved: { photos, identifiers, planItems } }` |
| `photo.upload_requested` | photo | — → `{ placeId, contentType, sizeBytes }` |
| `photo.status` | photo | `{ status, isCover }` → `{ status }` |
| `photo.set_cover` | photo | `{ wasCover }` → `{ placeId }` |

**BR-10 Permission checks belong to the caller.**
The place and photo services accept an actor but don't call `can()`. Every admin page/action that calls them must use `requireCan("place.approve" | "photo.approve" | "submission.review", { destinationId })` first. Enforced: by convention (`web/src/lib/auth/session.ts`).

**BR-11 Public pages refresh when visibility changes.**
`approvePlace`, `mergePlaces`, approved `createPlace` and edits to approved places call `revalidatePublicData(destination slugs)`.

**BR-12 Every source uses one pipeline (planned, M6).**
Staff, community and import input all become `submissions` in one queue; staff "create and approve" uses the same code path so identity checks and audit always run. Source: `docs/plans/mvp-build-plan.md` §2.

## Edge cases

- **Rejected places can be approved later** (`approvePlace` only blocks `merged`), which makes "undo reject" possible; `hidden` → `approved` works the same way.
- **Merging a published place into a pending one** is allowed (only `merged`/`rejected` targets are refused); the redirect would then point at a place visitors can't see until it's approved.
- **Merged places can't be edited** (`updatePlace` throws, "edit the survivor").
- **Identifiers always move on merge**: `(kind, value)` is globally unique, so they can't collide with the target's.
- **Photo status changes don't revalidate the public cache** — see open questions.

## Open questions

- Should `setPhotoStatus` / `setCoverPhoto` call `revalidatePublicData`? Today an approved photo or new cover appears only after the cache's `cacheLife` window.
- Hide/unhide a published place (`hidden`) — which role, and does it need a reason?
- Should merging into a `pending` target be blocked, or should merge also approve the target?
- How are `report` submissions resolved (hide place, edit, dismiss)?
- Guest edits to existing places in the MVP? (plan §7 Q2)
