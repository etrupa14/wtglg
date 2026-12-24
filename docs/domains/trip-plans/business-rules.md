# Trip plans — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | No login needed: plans are kept in this browser's localStorage under `wtglg.v1`. | `web/src/lib/plans/store.ts` | MVP guest-first; server sync is M5 |
| BR-2 | "Add" puts the place in the most recently updated plan for the place's destination; if none exists, a plan named "<Destination> trip" is created. | `addToPlan`, `planForDestination` | One plan per trip by default |
| BR-3 | A place appears at most once per plan (matched by `placeId`). | `addToPlan` | — |
| BR-4 | A place shows as "in your plan" if any plan (any destination) contains its `placeId`; the card toggle removes it from that plan. | `isInAnyPlan`, `AddButton`, `PlaceActions` | — |
| BR-5 | Plan items are snapshots (name, slug, category, tone, coordinates) taken when added; plans render without fetching. | `toPlanItem` in `web/src/components/plan-item.ts` | Works offline-ish and fast |
| BR-6 | Stops are ordered manually with up/down buttons; order is the route order. | `moveItem`, `PlanDetail` | Plan says drag-and-drop; optimisation is later |
| BR-7 | Renaming to a blank name keeps the old name. | `renamePlan` | — |
| BR-8 | One stop → directions from the visitor's current location. Two or more → origin = first stop, destination = last, the rest as waypoints. | `directionsUrl`, `routeUrls` in `web/src/lib/maps.ts` | Google Maps URLs, no API key (plan) |
| BR-9 | Google Maps allows 9 waypoints, so routes longer than 11 stops are split into parts of up to 11; each part starts at the previous part's last stop. | `MAX_WAYPOINTS`, `routeUrls`; `maps.test.ts` | Maps waypoint limit |
| BR-10 | Distances between stops are straight-line (haversine), labelled as such. | `distanceKm`, `formatDistance` | No routing API |
| BR-11 | Share links carry the plan name and `destination/slug` stops in the query string; anyone with the link can view and copy. | `shareUrl`; `web/src/app/plans/shared/page.tsx` | Interim until M5 share tokens |
| BR-12 | Shared plans show at most 50 stops and an 80-char name; stops that don't resolve to an approved place in an active destination are silently dropped. | Shared page | Visitors never see unapproved places |
| BR-13 | "Save to my plans" creates a new, independent plan with the shared name, the first stop's destination and fresh snapshots. | `CopyPlanButton` | — |
| BR-14 | Plans are per browser; open tabs stay in sync via the `storage` event. | `subscribe` in store | — |

## Edge cases

- **Legacy `pl_*` items** (before the database, sample data used ids like `pl_<slug>`; places now have UUIDs). The plan pages still render these items fine and their links work, because rendering uses the snapshot and links use `destinationSlug/slug`. But:
  - `isInAnyPlan` compares `placeId`, so the place page and cards show "Add to plan" for a place that is already in a plan.
  - Adding it again appends a **second entry for the same place** (new UUID) to the same plan; the route then visits it twice.
  - The card "✓" can't remove the legacy entry (it isn't recognised); it can be removed from the plan detail page (removal there uses the item's own `placeId`).
  - Sharing works (slugs), and "Save to my plans" from the shared page produces a clean plan with UUIDs — a manual migration path.
  - There is no migration in `store.ts` (no schema version beyond the key name `wtglg.v1`).
- **Stale snapshots:** a renamed, re-slugged, rejected or hidden place keeps its old name in a plan and its link may 404. Shared links drop such stops instead.
- **Shared route only covers the first part:** the shared page renders `routeUrls(items)[0]` only, so a shared plan with more than 11 stops opens a route to stop 11 and the rest is missing (plan detail shows all parts).
- **Mixed destinations:** a shared link may list stops from several destinations; the copy is filed under the first stop's destination.
- **Duplicates in shared links** are not deduped; the shared list uses `placeId` as React key, so a duplicated stop produces a key warning.
- **Plan ids** are the first 8 hex chars of a UUID — fine per browser, but not suitable as server ids.
- **Corrupt localStorage** JSON is treated as empty; the next write overwrites it.
- **Not hydrated:** server render and first client render show no plan UI (prevents mismatches); plan pages return nothing until hydrated.

## Open questions

- M5 migration: how localStorage plans (including legacy `pl_*` items) get uploaded — resolve by `destinationSlug/slug` rather than `placeId`?
- Should a place be in at most one plan, or one per plan (current toggle removes from the first plan found)?
- Keep the query-string share link alongside `/p/<shareToken>` once M5 ships?
