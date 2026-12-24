# Moderation — architecture

```mermaid
flowchart LR
  subgraph Sources
    ST[Staff entry]
    CS[Community submission<br/>planned M6]
    IM[Import<br/>planned M7]
  end
  SUB[(submissions<br/>status pending)]
  Q[/admin/queue<br/>placeholder → M6/]
  CAN[can()<br/>submission.review / place.approve / photo.approve]
  FM[findMatches<br/>lib/places/matches.ts]
  PS[approvePlace / rejectPlace / mergePlaces<br/>lib/places/service.ts]
  PH[setPhotoStatus / setCoverPhoto<br/>lib/photos/intake.ts]
  AUD[writeAudit<br/>lib/audit.ts]
  DB[(places, photos, place_identifiers,<br/>slug_redirects, plan_items, audit_log)]
  RV[revalidatePublicData<br/>lib/data]

  ST -.-> SUB
  CS -.-> SUB
  IM -.-> SUB
  SUB -.-> Q
  Q --> CAN
  Q -.-> FM
  Q -.-> PS
  Q -.-> PH
  PS --> AUD
  PH --> AUD
  PS --> DB
  PH --> DB
  AUD --> DB
  PS --> RV
```

Dashed edges are planned (M6); solid edges exist in code today.

## web

| Component | Path | Responsibility |
|---|---|---|
| Place moderation | `web/src/lib/places/service.ts` | `approvePlace(id, actor)`, `rejectPlace(id, actor, reason?)`, `mergePlaces(sourceId, targetId, actor)`; each in one transaction with row locks and an audit entry |
| Place create/update | `web/src/lib/places/service.ts` | `createPlace(input, { ...actor, approve })` — pending unless staff pass `approve: true` ("create and approve"); `updatePlace` |
| Duplicate suggestions | `web/src/lib/places/matches.ts` | `findMatches(query)` — identifier hit, within 500 m, or similar name in the same destination; ranked by `scoreMatch`; excludes `merged`/`rejected` (`NON_MATCHABLE_STATUSES`) |
| Errors | `web/src/lib/places/errors.ts` | `PlaceNotFoundError`, `InvalidPlaceStateError`, `PlaceValidationError`, `DuplicateIdentifierError` (names the existing place) |
| Public barrel | `web/src/lib/places/index.ts` | Server-only exports |
| Photo moderation | `web/src/lib/photos/intake.ts` | `setPhotoStatus(photoId, status, { staffId })`, `setCoverPhoto(placeId, photoId, { staffId })` |
| Match scoring | `web/src/lib/identity/match.ts` | Weights and thresholds (`STRONG_DISTANCE_M` 150, `WEAK_DISTANCE_M` 500, `LIKELY_DUPLICATE` 0.75, `MIN_REPORTED_SCORE` 0.35) |
| Audit | `web/src/lib/audit.ts` | `writeAudit(tx, entry)` |
| Public cache | `web/src/lib/data/index.ts` | `revalidatePublicData(destinationSlugs)` — invalidates cache tags for public reads (only approved places/photos in active destinations are shown) |
| Permissions | `web/src/lib/permissions.ts` | `place.approve`, `photo.approve`, `submission.review`, `place.edit` (admin + moderator, destination-scoped) |
| Queue page | `web/src/app/admin/(console)/queue/page.tsx` | `requireCan("submission.review")`; text "Submissions waiting for review will appear here. Coming in a later milestone." |

## Data model (`web/src/db/schema.ts`)

| Table / enum | Moderation-relevant fields |
|---|---|
| `place_status` | `pending`, `approved`, `rejected`, `hidden`, `merged` |
| `photo_status` | `pending`, `approved`, `rejected` |
| `places` | `status`, `published_at` (first approval), `merged_into_id`, `created_by_id` |
| `photos` | `status`, `is_cover` (partial unique index: one cover per place), `rights_confirmed_at`, `credit`, `source_url` |
| `slug_redirects` | Old slugs of renamed/merged places → surviving place |
| `submissions` | `kind` (new_place \| edit \| photo \| report), `origin` (staff \| community \| import), `payload` jsonb, `match_candidates` jsonb (`{ placeId, score, reasons }[]`), `status` (pending \| approved \| rejected \| merged), `reviewed_by_id`, `reviewed_at`, `decision_note`; index `(status, created_at)` — **no code reads or writes it yet** |
| `audit_log` | Every decision, see business rules |

## Tests

- `web/src/lib/places/places.test.ts` — approve (idempotent, sets `publishedAt`, revalidates), reject (only pending), merge (moves photos/identifiers/plan items, slug redirect, cover handling, repointing earlier merges, invalid merges), `findMatches`.
- `web/src/lib/photos/intake.test.ts` — approve and exactly one cover, only approved photos can be cover.

Both need the local Postgres.
