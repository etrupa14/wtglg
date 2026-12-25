# Moderation

> Nothing reaches the public until the admin or a moderator approves it. Staff approve, reject (with a note), hide, unhide, re-open or merge places; work the community queue of suggested places, edits and reports; and review photos. Every decision is written to the audit log and shown in a place's history.

## Status

| Ticket | Description | Status |
|---|---|---|
| M2 | Place lifecycle services: `approvePlace`, `rejectPlace`, `hidePlace`, `unhidePlace`, `reopenPlace`, `mergePlaces`, duplicate suggestions (`findMatches`), audit | ✅ Live (services check `can()` themselves) |
| M3 | Places admin: status actions with confirmation (approve / reject with note / hide / unhide / re-open), merge panel, audit history on `/admin/places/[id]` | ✅ Live |
| M4 | Photo moderation: `setPhotoStatus`, `setCoverPhoto`, `reprocessPhoto`; `/admin/photos` review page and per-place photo management | ✅ Live |
| M1 | Permission actions `place.edit`, `place.approve`, `photo.approve`, `submission.review` | ✅ Live |
| M6 | Community queue `/admin/queue` over `submissions` (tabs, duplicates, approve with overrides, partial edit approval, report handled/hide, reject with note, merge) | ✅ Live |
| M7 | Imports into the same queue (`origin = import`) | 📋 Planned (see [source-ingestion](../source-ingestion/README.md)) |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | `lib/places/service.ts` + `matches.ts`, `lib/submissions/review.ts`, `lib/photos/intake.ts` + `admin.ts`, `lib/audit.ts`; admin pages `/admin/queue`, `/admin/queue/[id]`, `/admin/places`, `/admin/places/[id]`, `/admin/places/[id]/photos`, `/admin/photos` |
| Postgres / PostGIS | `places`, `photos`, `place_identifiers`, `slug_redirects`, `plan_items`, `submissions`, `audit_log` |
| Next cache | `revalidatePublicData` refreshes public pages after a place or photo becomes or stops being visible |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — place status changes, merge, photo review, community queue
- [Roles](./roles.md) — who may moderate what
- [Business rules](./business-rules.md) — state machine, rules, edge cases, known gaps

## Related domains

- [staff-access](../staff-access/README.md) — `can()` and the moderator role
- [places](../places/README.md) — the records being moderated; `createPlace` / `updatePlace`
- [place-identity](../place-identity/README.md) — duplicate scoring behind merge suggestions
- [photos](../photos/README.md) — upload pipeline; photos start `pending`
- [community-submissions](../community-submissions/README.md) — guest input that lands in the queue
- [source-ingestion](../source-ingestion/README.md) — planned imports into the same queue
