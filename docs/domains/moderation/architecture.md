# Moderation — architecture

```mermaid
flowchart LR
  subgraph Sources
    ST[Staff entry<br/>/admin/places/new]
    CS[Community submission<br/>/suggest]
    GP[Guest / staff photo]
    IM[Import<br/>planned M7]
  end
  SUB[(submissions<br/>status pending)]
  Q[/admin/queue<br/>lib/submissions/review.ts/]
  PL[/admin/places · /admin/places/id<br/>status actions, merge, history/]
  PHP[/admin/photos · /admin/places/id/photos/]
  CAN[can()<br/>submission.review / place.edit / place.approve / photo.approve]
  FM[findMatches<br/>lib/places/matches.ts]
  PS[approve / reject / hide / unhide / reopen / mergePlaces<br/>createPlace / updatePlace<br/>lib/places/service.ts]
  PH[setPhotoStatus / setCoverPhoto / reprocessPhoto<br/>lib/photos]
  AUD[writeAudit<br/>lib/audit.ts]
  DB[(places, photos, place_identifiers,<br/>slug_redirects, plan_items, audit_log)]
  RV[revalidatePublicData<br/>lib/data]

  CS --> SUB
  IM -.-> SUB
  SUB --> Q
  ST --> PL
  GP --> PHP
  Q --> CAN
  PL --> CAN
  PHP --> CAN
  CS --> FM
  Q --> PS
  PL --> PS
  PHP --> PH
  PS --> CAN
  PH --> CAN
  PS --> AUD
  PH --> AUD
  Q --> AUD
  PS --> DB
  PH --> DB
  AUD --> DB
  PS --> RV
  PH --> RV
```

Dashed edges are planned (M7); solid edges exist in code. Staff-created places do **not** go through `submissions`. `/admin/review` (`web/src/lib/review/index.ts`: `listReview`, `reviewCount`) merges everything waiting into one oldest-first list with a destination filter: visitor new places, edits and reports and staff imports (from `submissions`), pending photos and staff drafts (pending places). Rows open the existing screens: `/admin/queue/<id>`, `/admin/places/<id>/photos`, `/admin/places/<id>`. The old `/admin/queue` and `/admin/photos` pages remain but are not in the nav. Each source is shown only if the user holds its permission (`submission.review`, `photo.approve`, `place.edit`) and is scoped to their destinations; the nav badge uses the same rules.

Adding a place by hand (`/admin/places/new`) has an optional Facebook link: a Page link prefills empty fields through the existing Facebook fetch, and any link is kept as a `source_imports` row (`recordPlaceSource`, audit `import.place_source` naming the place) when the place is saved. The place itself is saved as before (pending, or approved directly); it does not detour through Review. Several places from one post still use `/admin/imports/new`.

## web

| Component | Path | Responsibility |
|---|---|---|
| Place moderation | `web/src/lib/places/service.ts` | `approvePlace`, `rejectPlace(id, staff, reason?)`, `hidePlace(id, staff, reason?)`, `unhidePlace`, `reopenPlace`, `mergePlaces(sourceId, targetId, staff)`; each takes a `StaffActor`, calls `authorize()` → `can()` inside (`PlacePermissionError`), runs in one transaction with row locks and an audit entry |
| Place create/update | `web/src/lib/places/service.ts` | `createPlace(input, { type: "staff", staff, approve })` — pending unless staff pass `approve: true` (needs `place.approve` too); `updatePlace(id, patch, staff)` changes only the fields given |
| Duplicate suggestions | `web/src/lib/places/matches.ts` | `findMatches(query)` — identifier hit, within 500 m, or similar name in the same destination; ranked by `scoreMatch`; excludes `merged`/`rejected` (`NON_MATCHABLE_STATUSES`) |
| Errors | `web/src/lib/places/errors.ts` | `PlaceNotFoundError`, `InvalidPlaceStateError`, `PlaceValidationError`, `DuplicateIdentifierError` (names the existing place), `PlacePermissionError` |
| Places admin | `web/src/app/admin/(console)/places/**` | `actions.ts` (`placeStatusAction` — reject needs a note; `mergePlaceAction`; `searchMergeTargets`), `StatusActions.tsx` (confirmation panels per status), `MergePanel.tsx`, `[id]/page.tsx` (History: last 50 `audit_log` rows for the place, from `queries.ts`) |
| Community queue | `web/src/lib/submissions/review.ts` | `listQueue`, `queueCounts`, `getSubmission`, `approveSubmission`, `rejectSubmission`, `mergeSubmission`; scope filter for lists, `can("submission.review", { destinationId })` per record; `PlacePermissionError` from the place service becomes `SubmissionForbiddenError` |
| Queue pages | `web/src/app/admin/(console)/queue/page.tsx`, `[id]/page.tsx`, `actions.ts`, `_components/Decisions.tsx`, `_lib/format.ts` | Tabs New places / Edits / Reports with pending counts, destination filter, decided view; detail with submitted data, duplicates + merge buttons, approve / handle, reject / dismiss |
| Photo moderation | `web/src/lib/photos/intake.ts` | `setPhotoStatus(photoId, status, staff)`, `setCoverPhoto(placeId, photoId, staff)`; check `photo.approve` themselves; approving copies variants to the public prefix, unpublish/reject delete copies, then `revalidatePublicData`. `processPhoto` re-reads the row `FOR UPDATE` and publishes only if still approved |
| Photo admin | `web/src/lib/photos/admin.ts`, `web/src/app/admin/(console)/photos/**`, `.../places/[id]/photos/**` | `listPendingPhotos(staff)` (scope-filtered, oldest 100), `listPlacePhotos`, presigned previews (`previewUrlFor`), `updatePhotoDetails`, `reprocessPhoto` (`photo.approve`; not for rejected photos) |
| Match scoring | `web/src/lib/identity/match.ts` | Weights and thresholds (`STRONG_DISTANCE_M` 150, `WEAK_DISTANCE_M` 500, `LIKELY_DUPLICATE` 0.75, `MIN_REPORTED_SCORE` 0.35) |
| Audit | `web/src/lib/audit.ts` | `writeAudit(tx, entry)` |
| Public cache | `web/src/lib/data/index.ts` | `revalidatePublicData(destinationSlugs)` — invalidates cache tags for public reads (only approved places/photos in active destinations are shown) |
| Permissions | `web/src/lib/permissions.ts` | `place.edit`, `place.approve`, `photo.approve`, `submission.review` (admin + moderator, destination-scoped) |

## Data model (`web/src/db/schema.ts`)

| Table / enum | Moderation-relevant fields |
|---|---|
| `place_status` | `pending`, `approved`, `rejected`, `hidden`, `merged` |
| `photo_status` | `pending`, `approved`, `rejected` |
| `places` | `status`, `published_at` (first approval), `merged_into_id`, `created_by_id`, `is_community_pick` |
| `photos` | `status`, `is_cover` (partial unique index: one cover per place), `rights_confirmed_at`, `credit`, `source_url` |
| `slug_redirects` | Old slugs of renamed/merged places → surviving place |
| `submissions` | `kind` (`new_place` \| `edit` \| `report` used; `photo` unused), `origin` (`community` used; `staff`, `import` unused), `payload`, `match_candidates`, `status` (pending \| approved \| rejected \| merged), `reviewed_by_id`, `reviewed_at`, `decision_note`; index `(status, created_at)` |
| `audit_log` | Every decision, see business rules |

## Tests

- `web/src/lib/places/places.test.ts` — approve/reject/hide/unhide/reopen, permission checks in the service, merge (moves photos/identifiers/plan items, slug redirect, cover handling, repointing earlier merges, invalid merges), partial updates, `findMatches`.
- `web/src/app/admin/(console)/places/actions.test.ts` — admin place actions.
- `web/src/lib/submissions/submissions.test.ts` — intake, limits, queue scoping, approve/reject/merge.
- `web/src/lib/photos/intake.test.ts`, `admin.test.ts` — photo status, cover, processing race, admin helpers.

These need the local Postgres.
