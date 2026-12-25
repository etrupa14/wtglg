# Places

> A place is one real-world spot a visitor can go to: a café, a beach, a viewpoint, an island tour. Each place belongs to one destination and one category, has a pin on the map, and moves through a moderation lifecycle (pending, approved, rejected, hidden, merged). Visitors only ever see **approved** places in **active** destinations. Every way a place enters the system (staff, community, later imports) goes through one service, so slugs, identity checks and the audit log always run.

## Status

| Milestone / ticket | Description | Status |
|---|---|---|
| M2 | Place service: create, update, approve, reject, hide, unhide, re-open, merge, with slugs, identifiers, audit and permission checks inside the service (`web/src/lib/places/service.ts`) | ✅ Live (service + DB tests) |
| M2 | Likely-duplicate lookup before create (`findMatches`) | ✅ Live (used by the admin form and by community submissions) |
| M2 | Places admin: list with search and filters, create form with live duplicate check, edit, status changes with confirmation, merge, history (`/admin/places`) | ✅ Live (action + DB tests) |
| M2 | Partial updates leave fields they don't mention untouched (bug fix: the patch schema used to re-apply defaults and blank `description` / `area` / `address`) | ✅ Fixed (tested: "a partial update leaves every field it doesn't mention untouched") |
| M3 | Visitor reads of approved places (see [discovery](../discovery/README.md)) | ✅ Live |
| _(no ticket)_ | "Hide" / "unhide" a published place, "re-open" a rejected one (`hidePlace`, `unhidePlace`, `reopenPlace`) | ✅ Live (DB tests) |
| _(no ticket)_ | Edit Facebook / Instagram / Threads / Google identifiers of an existing place | ❌ Not implemented (settable only on create, or moved by a merge) |
| M6 | Community submissions and the moderation queue feeding `createPlace` / `updatePlace` / `hidePlace` (see [community-submissions](../community-submissions/README.md)) | ✅ Live |
| _(sample)_ | Sample places seeded by `npm run db:seed` from `web/src/lib/data/sample.ts` | ✅ Live (dev/preview data) |

## Apps involved

| App | Role in this feature |
|---|---|
| `web/` (Next.js, App Router) | One app for public pages, admin and the place service |
| Postgres + PostGIS + pg_trgm | `places` table, geo index, trigram index |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — admin screens, create, rename, status changes, merge
- [Roles](./roles.md) — who may create, edit, approve and merge
- [Business rules](./business-rules.md) — lifecycle, validation, edge cases
- [Troubleshooting](./troubleshooting.md) — failure modes

## Related domains

- [staff-access](../staff-access/README.md) — `place.edit` / `place.approve`, checked by the service itself
- [place-identity](../place-identity/README.md) — slugs, normalised names/addresses, identifiers and match scoring used by every write
- [cities](../cities/README.md) — every place belongs to one destination; the destination slug is the first URL segment
- [discovery](../discovery/README.md) — the visitor screens that read approved places
- [moderation](../moderation/README.md) — the queue approves submissions through this service; place status changes happen on `/admin/places/<id>`
- [community-submissions](../community-submissions/README.md) — suggested places and edits become places through `createPlace` / `updatePlace`
- [photos](../photos/README.md) — photos hang off a place (managed at `/admin/places/<id>/photos`) and move with it on merge
- [trip-plans](../trip-plans/README.md) — plan items reference places and move with them on merge
