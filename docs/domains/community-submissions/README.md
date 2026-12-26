# Community submissions

> Visitors don't need an account to contribute. Any guest can suggest a new place, suggest an edit to a published place, or report a problem with one — and every contribution is held for approval by the admin or a moderator before anyone else sees it. Submissions are rate-limited, guarded by a honeypot, and checked for duplicates before they reach the queue. Approved suggestions are published as **community picks**. (Guest photos go through their own flow: see [photos](../photos/README.md).)

**State: live (M6).** `/suggest` (new place) and `/suggest/edit?place=<destination>/<slug>` (edit or report, linked from every place page) write `submissions` rows; staff work them in `/admin/queue`.

## Status

| Ticket | Description | Status |
|---|---|---|
| M0/M2 | `submissions` table, `submission_kind` / `submission_origin` / `submission_status` enums, `guests` table | ✅ Live |
| M4 | Photo intake service accepts a guest submitter and requires the rights tick | ✅ Live (guest "Add a photo" on the place page; see photos) |
| M5 | Server-side guest session (`wtg_guest` httpOnly cookie → `guests` row, `ensureGuest`) | ✅ Live |
| M6 | `/suggest`: suggest a place (pin from a Google Maps link, `lat, lng`, or "use my location") | ✅ Live |
| M6 | `/suggest/edit`: suggest an edit / report a problem; "Suggest an edit or report a problem" link on the place page | ✅ Live |
| M6 | Limits: 5 submissions/day per guest (database), 20/day per IP (in-process); honeypot | ✅ Live |
| M6 | Review in `/admin/queue` (tabs, duplicates, merge, approve with overrides, partial edit approval, report handled/hide, reject with note) | ✅ Live (see [moderation](../moderation/README.md)) |
| _(no ticket)_ | Optional nickname on `/suggest`, and an optional email asked only after sending (stored on `guests`, unverified, reviewers only) | ✅ Built 2026-12-27 |
| _(no ticket)_ | "My suggestions" page for a guest | ❌ Not implemented |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | `app/suggest/**` (pages, forms, server actions), `components/SuggestEditLink.tsx`, `lib/submissions/**` (intake + review services), `lib/guests/session.ts`, `lib/rate-limit.ts`, `app/admin/(console)/queue/**` |
| Postgres | `submissions`, `guests`, `places`, `place_identifiers`, `audit_log` |

## Docs

- [Architecture](./architecture.md) — components, data model, payloads
- [Data flow](./data-flow.md) — suggest a place / edit / report → queue → decision
- [Roles](./roles.md) — guests vs staff
- [Business rules](./business-rules.md) — limits, validation, decisions, edge cases, known gaps

## Related domains

- [moderation](../moderation/README.md) — where submissions are reviewed
- [guest-sessions](../guest-sessions/README.md) — the anonymous guest id that owns a submission
- [photos](../photos/README.md) — guest photo uploads (rights tick, own review page)
- [place-identity](../place-identity/README.md) — duplicate candidates stored on the submission
- [source-ingestion](../source-ingestion/README.md) — planned staff-only imports into the same queue
