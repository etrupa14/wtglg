# Moderation

> Nothing reaches the public until the admin or a moderator approves it. Moderation is the single approval step for every new place, edit and photo — whether staff entered it, a visitor suggested it, or it was imported from a social post. Staff approve, reject, or merge a duplicate into an existing place; every decision is written to the audit log.

## Status

| Ticket | Description | Status |
|---|---|---|
| M2 | Place lifecycle services: `approvePlace`, `rejectPlace`, `mergePlaces`, duplicate suggestions (`findMatches`), audit | ✅ Live (service layer, tested; no UI calls them yet) |
| M4 | Photo moderation services: `setPhotoStatus`, `setCoverPhoto` | ✅ Live (service layer) |
| M1 | Permission actions `place.approve`, `photo.approve`, `submission.review`; `/admin/queue` page gated | ✅ Live (page is a placeholder) |
| M6 | Unified review queue over `submissions` (list, detail, duplicate suggestions, approve / reject / merge) | 📋 Planned |
| _(no ticket)_ | Hide / unhide a published place | ❌ Not implemented (`hidden` status exists, no service) |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | `lib/places/service.ts` + `matches.ts`, `lib/photos/intake.ts`, `lib/audit.ts`, `/admin/queue` (placeholder) |
| Postgres / PostGIS | `places`, `photos`, `place_identifiers`, `slug_redirects`, `plan_items`, `submissions`, `audit_log` |
| Next cache | `revalidatePublicData` refreshes public pages after a place becomes or stops being visible |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — approve, reject, merge, photo approval, planned queue
- [Roles](./roles.md) — who may moderate what
- [Business rules](./business-rules.md) — state machine, rules, edge cases

## Related domains

- [staff-access](../staff-access/README.md) — `can()` and the moderator role
- [places](../places/README.md) — the records being moderated; `createPlace` / `updatePlace`
- [place-identity](../place-identity/README.md) — duplicate scoring behind merge suggestions
- [photos](../photos/README.md) — upload pipeline; photos start `pending`
- [community-submissions](../community-submissions/README.md) — guest input that lands in the queue
- [source-ingestion](../source-ingestion/README.md) — imported candidates that land in the queue
