# Community submissions

> Visitors don't need an account to contribute. Any guest can suggest a new place, an edit to an existing place, or a photo, or report a problem — and every contribution is held for approval by the admin or a moderator before anyone else sees it. Submissions are rate-limited per guest and checked for duplicates before they reach the queue.

**State: planned (M6).** Only the data model exists (`submissions`, `guests`, the enums). There is no submit page, API, rate limit or queue UI yet. Everything below marked _planned_ is the design from `docs/plans/mvp-build-plan.md`, not current behaviour.

## Status

| Ticket | Description | Status |
|---|---|---|
| M0/M2 | `submissions` table, `submission_kind` / `submission_origin` / `submission_status` enums, `guests` table | ✅ Live (schema only, unused) |
| M4 | Photo intake service accepts a guest submitter and requires the rights tick | ✅ Live (service; no guest UI) |
| M5 | Server-side guest session (signed cookie → `guests` row) | 📋 Planned (plans currently live in `localStorage`) |
| M6 | `/submit` page: suggest a place / photo; edits and reports | 📋 Planned |
| M6 | Per-guest rate limits | 📋 Planned |
| M6 | Submissions in the unified moderation queue | 📋 Planned |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | _Planned_: `app/(public)/submit/page.tsx`, guest-scoped mutation API; existing `lib/photos/intake.ts`, `lib/places/matches.ts` |
| Postgres | `submissions`, `guests`, `photos`, `audit_log` |
| S3 / object storage | Guest photo originals via presigned PUT (existing photo pipeline) |

## Docs

- [Architecture](./architecture.md) — data model and planned components
- [Data flow](./data-flow.md) — planned submit → queue → decision
- [Roles](./roles.md) — guests vs staff
- [Business rules](./business-rules.md) — rules (current and planned), open questions

## Related domains

- [moderation](../moderation/README.md) — where submissions are reviewed
- [guest-sessions](../guest-sessions/README.md) — the anonymous guest id that owns a submission
- [photos](../photos/README.md) — rights confirmation and upload pipeline
- [place-identity](../place-identity/README.md) — duplicate candidates stored on the submission
- [source-ingestion](../source-ingestion/README.md) — the other non-staff route into the same queue
