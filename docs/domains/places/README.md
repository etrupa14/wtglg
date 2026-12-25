# Places

> A place is one real-world spot a visitor can go to: a café, a beach, a viewpoint, an island tour. Each place belongs to one destination and one category, has a pin on the map, and moves through a moderation lifecycle (pending, approved, rejected, hidden, merged). Visitors only ever see **approved** places in **active** destinations. Every way a place enters the system (staff, community, later imports) goes through one service, so slugs, identity checks and the audit log always run.

## Status

| Milestone / ticket | Description | Status |
|---|---|---|
| M2 | Place service: create, update, approve, reject, hide, unhide, re-open, merge, with slugs, identifiers, audit and permission checks inside the service (`web/src/lib/places/service.ts`) | ✅ Live (service + DB tests) |
| M2 | Likely-duplicate lookup before create (`findMatches`) | ✅ Live (used by the admin form and by community submissions) |
| M2 | Places admin: list with search and filters, edit, status changes with confirmation, merge, history (`/admin/places`) | ✅ Live (action + DB tests) |
| MVP | ~~Staff admin simplified: add a place = paste its Facebook page link, then a short form~~ Replaced 2026-12-26 by the one-screen place editor below | Superseded |
| MVP (2026-12-26) | Place editor redesign: add and edit share one form of cards (Basics, About, Tags, Contact & hours, Highlights) with a sticky action bar. Add is one screen, manual (owner decision: no screenshot/AI reading, no auto-fetch). Optional Facebook page link at the top is checked on blur ("Already added: X" blocks saving). A Google Maps place link offers "Use name from Google Maps"; a pin preview links to Google Maps. Unsaved-changes warning, Enter moves to the next field, focus jumps to the first error. See [Place editor](./place-editor.md) | ✅ Live (action + pure + SSR smoke; not browser-tested) |
| MVP (2026-12-26) | Facebook auto-fill ("Fill from Facebook" on add, "Refetch from Facebook" on edit, "Fetch details from Facebook" on imports) hidden unless `FACEBOOK_FETCH_ENABLED=true`; the server actions refuse too. Code kept | ✅ Live (action tests) |
| MVP (2026-12-26) | Tags: `tags` + `place_tags` tables (migration `0003_place_tags`), chips on the form and the public place page, filter chips on the city page, tags in `places-backup` | ✅ Live (service + action tests) |
| MVP (2026-12-26) | "Purist" tags (migration `0005_tag_groups`): tag groups (Good for, Vibe, Practical, Price (pick one), and per category Coffee & craft, Kitchen, Drinks, Outdoors, Stay type), category scoping, active flag, category change drops tags, Settings → Tags admin screen, grouped chips + price next to the category on the place page, focused city filters | ✅ Live (service, action and settings tests; Playwright screenshots) |
| MVP (2026-12-26) | Author verified highlight (migration `0006_author_verified`): `verified_at` / `verified_by`, switch in Highlights (needs `place.approve`), badge on the place page and cards, "Author verified" city filter, in `places-backup` | ✅ Live (service + action tests; screenshots) |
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
- [Place editor](./place-editor.md) — the staff add/edit form and tags: layout, states, keyboard, Facebook flag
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
