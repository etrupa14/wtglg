# Places

> A place is one real-world spot a visitor can go to: a café, a beach, a viewpoint, an island tour. Each place belongs to one destination and one category, has a pin on the map, and moves through a moderation lifecycle (pending, approved, rejected, hidden, merged). Visitors only ever see **approved** places in **active** destinations. Every way a place enters the system (staff, community, import) is meant to end up here through one service, so slugs, identity checks and the audit log always run.

## Status

| Milestone / ticket | Description | Status |
|---|---|---|
| M2 | Place service: create, update, approve, reject, merge, with slugs, identifiers and audit (`web/src/lib/places/service.ts`) | ✅ Live (service + DB tests; no UI calls it yet) |
| M2 | Likely-duplicate lookup before create (`findMatches`) | ✅ Live (service only) |
| M2 | Places admin screen: list, create/edit form with live duplicate check | ❌ Not implemented (`/admin/places` is a stub page) |
| M3 | Visitor reads of approved places (see [discovery](../discovery/README.md)) | ✅ Live |
| _(no ticket)_ | "Hide" a published place (`hidden` status exists, no service function) | ❌ Not implemented |
| M6 | Community submissions and the moderation queue feeding `createPlace` | 📋 Planned |
| _(sample)_ | Sample places seeded by `npm run db:seed` from `web/src/lib/data/sample.ts` | ✅ Live (dev/preview data) |

## Apps involved

| App | Role in this feature |
|---|---|
| `web/` (Next.js, App Router) | One app for public pages, admin and the place service |
| Postgres + PostGIS + pg_trgm | `places` table, geo index, trigram index |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — create, rename, approve, merge
- [Roles](./roles.md) — who may create, edit, approve and merge
- [Business rules](./business-rules.md) — lifecycle, validation, edge cases
- [Troubleshooting](./troubleshooting.md) — failure modes

## Related domains

- [place-identity](../place-identity/README.md) — slugs, normalised names/addresses, identifiers and match scoring used by every write
- [cities](../cities/README.md) — every place belongs to one destination; the destination slug is the first URL segment
- [discovery](../discovery/README.md) — the visitor screens that read approved places
- moderation — approve / reject / merge will be driven from the queue (M6)
- photos — photos hang off a place and move with it on merge
- trip-plans — plan items reference places and move with them on merge
