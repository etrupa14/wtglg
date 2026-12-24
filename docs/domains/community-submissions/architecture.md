# Community submissions — architecture

**Planned (M6).** Solid edges exist today; dashed edges are planned.

```mermaid
flowchart LR
  G[Guest browser]
  SUBMIT[/submit page<br/>planned/]
  API[Guest-scoped mutation API<br/>planned]
  GS[Guest session cookie<br/>planned M5]
  RL[Rate limit<br/>planned]
  FM[findMatches<br/>lib/places/matches.ts]
  PI[requestPhotoUpload<br/>lib/photos/intake.ts]
  S3[(Object storage)]
  SUB[(submissions)]
  GU[(guests)]
  Q[/admin/queue<br/>moderation/]

  G -.-> SUBMIT -.-> API
  API -.-> GS -.-> GU
  API -.-> RL
  API -.-> FM
  API -.-> SUB
  API -.-> PI
  PI --> S3
  SUB -.-> Q
```

## Existing building blocks

| Component | Path | Responsibility today |
|---|---|---|
| Submissions table | `web/src/db/schema.ts` (`submissions`) | Columns ready; no reader/writer in code |
| Guests table | `web/src/db/schema.ts` (`guests`) | `id`, `created_at`, `last_seen_at`; no server code creates rows yet |
| Photo intake | `web/src/lib/photos/intake.ts` | `requestPhotoUpload` accepts `submittedBy: { guestId }`, requires `rightsConfirmed === true`, creates a `pending` photo, audits as `guest` |
| Duplicate search | `web/src/lib/places/matches.ts` | `findMatches` — to fill `submissions.match_candidates` |
| Place creation | `web/src/lib/places/service.ts` | `createPlace` accepts a `guest` actor (always `pending`; `approve` refused) |
| Audit | `web/src/lib/audit.ts` | `actor.type = "guest"` supported |
| Client plans store | `web/src/lib/plans/store.ts` | Random guest id in `localStorage` (not yet server-side) |

## Data model — `submissions`

| Column | Meaning |
|---|---|
| `kind` | `new_place` \| `edit` \| `photo` \| `report` |
| `origin` | `community` for guest input (`staff` and `import` are the other routes) |
| `place_id` | Existing place for `edit` / `photo` / `report`; null for `new_place`. Cascade-deleted with the place |
| `payload` | jsonb — proposed data (place fields, edit patch, photo id, report reason) |
| `guest_id` | Submitting guest (set null if the guest row is removed) |
| `staff_id`, `source_import_id` | Used by the other origins |
| `match_candidates` | jsonb `{ placeId, score, reasons }[]` computed at intake |
| `status` | `pending` (default) \| `approved` \| `rejected` \| `merged` |
| `reviewed_by_id`, `reviewed_at`, `decision_note` | Moderator decision |
| `created_at` | Queue order; index `(status, created_at)` |

## Planned components (from `docs/plans/mvp-build-plan.md` §5)

| Component | Planned path |
|---|---|
| Submit page | `app/(public)/submit/page.tsx` — "Suggest a place / photo" |
| Guest mutations | `app/api/` — upload presign, guest-scoped mutations |
| Guest cookie | `lib/guest/` — issue/verify signed cookie |
| Moderation logic | currently `lib/places/service.ts`; plan mentions `lib/moderation/` |
