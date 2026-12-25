# Community submissions — architecture

```mermaid
flowchart LR
  G[Guest browser]
  PP[Place page<br/>SuggestEditLink]
  SUG[/suggest<br/>SuggestPlaceForm/]
  EDIT[/suggest/edit?place=dest/slug<br/>EditPlaceForms/]
  ACT[Server actions<br/>app/suggest/actions.ts]
  GS[ensureGuest<br/>lib/guests/session.ts]
  SVC[submitNewPlace / submitEdit / submitReport<br/>lib/submissions/service.ts]
  RL[ipLimiter<br/>lib/rate-limit.ts]
  FM[findMatches<br/>lib/places/matches.ts]
  SUB[(submissions)]
  GU[(guests)]
  Q[/admin/queue<br/>lib/submissions/review.ts/]
  PS[createPlace / updatePlace / hidePlace<br/>lib/places/service.ts]

  G --> SUG --> ACT
  G --> PP --> EDIT --> ACT
  ACT --> GS --> GU
  ACT --> SVC
  SVC --> RL
  SVC --> FM
  SVC --> SUB
  SUB --> Q --> PS
```

## web

| Component | Path | Responsibility |
|---|---|---|
| Suggest a place page | `web/src/app/suggest/page.tsx`, `_components/SuggestPlaceForm.tsx` | Destination (active ones), name, category, pin, area, address, "What makes it good?", links. Linked from the header (`components/AppHeader.tsx`) |
| Suggest an edit / report page | `web/src/app/suggest/edit/page.tsx`, `_components/EditPlaceForms.tsx` | Looks the place up by `?place=<destination>/<slug>` (`findPublicPlace`, approved places only); two independent forms: "Change the details" and "Report a problem" |
| Place-page link | `web/src/components/SuggestEditLink.tsx`, used in `web/src/app/[city]/[place]/page.tsx` | "Suggest an edit or report a problem" |
| Form shell | `web/src/app/suggest/_components/PublicForm.tsx` | Field errors, success panel, hidden honeypot field `company` |
| Server actions | `web/src/app/suggest/actions.ts` | `suggestPlace`, `suggestEdit`, `reportPlace`: honeypot check, `ensureGuest()`, client IP via `clientIp(headers())`, maps service errors to form state; unknown errors logged by error code only |
| Intake service | `web/src/lib/submissions/service.ts` | Validates, checks limits (`LIMITS`), computes duplicates, inserts the row + `submission.create` audit in one transaction |
| Schemas | `web/src/lib/submissions/schemas.ts` | `newPlaceSchema`, `editSchema` (`EDITABLE_FIELDS`), `reportSchema` (`REPORT_REASONS`, `REQUEST_REASONS`, `RELATIONSHIPS`; requester fields required only for removal requests, then dropped from other reports), `decisionNoteSchema` |
| Removal page and legal pages | `web/src/app/removal/page.tsx`, `web/src/app/terms/page.tsx`, `web/src/app/privacy/page.tsx`, shared facts in `web/src/lib/legal.ts`, footer `web/src/components/SiteFooter.tsx` | Explain the process; "Request removal" deep links go to `/suggest/edit?place=…&reason=owner_unlist\|photo_removal#report` (report form shown first, reason preselected; `&photo=<id>` preselects a photo) |
| Photo thumbnails for the request form | `listPublicPhotos` in `web/src/lib/submissions/options.ts` | Approved photos of the place, cover first, 480px variant |
| Pin parsing | `web/src/lib/submissions/location.ts` | `parseLocation` (pure, no I/O), `isShortMapsLink`, `inPhilippines` (`PH_BOUNDS`), `mapsPinUrl` |
| Form options | `web/src/lib/submissions/options.ts` | `listSuggestOptions` (active destinations, categories), `findPublicPlace` |
| Review service | `web/src/lib/submissions/review.ts` | Queue list/counts/detail and approve/reject/merge — see [moderation](../moderation/architecture.md) |
| Errors | `web/src/lib/submissions/errors.ts` | `SubmissionValidationError` (with `fieldErrors`), `SubmissionRateLimitError`, `SubmissionNotFoundError`, `SubmissionStateError`, `SubmissionForbiddenError` |
| Guest session | `web/src/lib/guests/session.ts` | `ensureGuest()` creates the `guests` row and the `wtg_guest` cookie (only in actions); `getGuestId()` is read-only |
| Rate limiter | `web/src/lib/rate-limit.ts` | `createRateLimiter` (process-local sliding window), `clientIp` |
| Public tag | `web/src/lib/data/index.ts` | Places with `is_community_pick` get the `community` tag |
| Tests | `web/src/lib/submissions/submissions.test.ts`, `location.test.ts` | Intake, limits, review decisions; pin parsing |

## Data model — `submissions`

| Column | Meaning |
|---|---|
| `kind` | `new_place` \| `edit` \| `photo` \| `report`. Code writes `new_place`, `edit`, `report`; `photo` is unused (photos have their own status and review page) |
| `origin` | `community` for guest input (`staff` and `import` exist in the enum; nothing writes them yet) |
| `place_id` | Existing place for `edit` / `report`; null for `new_place` until approved/merged, then set to the created/target place. Cascade-deleted with the place |
| `payload` | jsonb — see below. Visitor-supplied: rendered as text, never HTML |
| `guest_id` | Submitting guest (set null if the guest row is removed) |
| `staff_id`, `source_import_id` | For the other origins (unused) |
| `match_candidates` | jsonb `{ placeId, score, reasons }[]` from `findMatches` at intake (`new_place` only) |
| `status` | `pending` (default) \| `approved` \| `rejected` \| `merged` |
| `reviewed_by_id`, `reviewed_at`, `decision_note` | Staff decision |
| `created_at` | Queue order and the per-guest daily count; index `(status, created_at)` |

### Payloads

| Kind | Payload |
|---|---|
| `new_place` | `{ name, destinationId, categoryId, lat, lng, area, address, description, why, links[] }` (pin rounded to 6 decimals; up to 5 links) |
| `edit` | `{ changes: { <field>: value, lat?, lng? }, note }` — only fields that differ from the current place |
| `report` | `{ reason, note }`; reason is `owner_unlist` \| `photo_removal` \| `wrong_info` \| `closed` \| `duplicate` \| `inappropriate` \| `other`. Removal requests (`owner_unlist`, `photo_removal`) also carry `requester: { name, email (lowercased), relationship: owner \| manager \| photographer }`; `photo_removal` carries `photos: string[] \| "all"` (photo ids of the place, or every approved photo at decision time). The requester is personal data: it lives only in the payload, is shown only on `/admin/queue/[id]`, never goes into `audit_log`, and must be purged within 12 months of the decision (see [docs/legal.md](../../legal.md); not yet implemented) |
