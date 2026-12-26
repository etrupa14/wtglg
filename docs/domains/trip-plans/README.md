# Trip plans

> Visitors collect places into a plan for a destination ("Siargao trip"), reorder the stops (drag or up/down), add a note per stop, and open the whole route in Google Maps — without logging in. Plans are offline-first: they are edited in the browser (localStorage `wtglg.v2`) and synced to the server in the background, owned by the visitor's anonymous guest cookie. Each server plan has a short share link `/p/<token>`; the person opening it can save a copy to their own plans.

> **2026-12-26:** "+" / "Save" now adds to one list across cities, **My places** (a plan with `destinationSlug ""`, `destination_id` null on the server). The one-plan-per-city lock is gone. Plans made before keep their city and keep working, including share links. A place already in any plan shows as saved there.

## Status

| Ticket | Description | Status |
|---|---|---|
| _(no ticket)_ | Add/remove a place to the destination's plan (heart/"+" on cards, "Add to plan" on the place page) | ✅ Live |
| _(no ticket)_ | My plans list, plan detail: rename, reorder, remove, delete | ✅ Live |
| _(no ticket)_ | Drag-and-drop reorder plus up/down buttons (keyboard and touch) | ✅ Live |
| _(no ticket)_ | Per-stop notes (max 280 chars), straight-line distance per leg and in total | ✅ Live |
| _(no ticket)_ | Google Maps route link in plan order, split at 9 waypoints; every route part linked | ✅ Live |
| _(no ticket)_ M5 | Background sync to `plans`/`plan_items`, owned by the guest cookie; last write wins per plan; plans come back after localStorage is cleared (same browser cookie) | ✅ Live |
| _(no ticket)_ M5 | Share tokens: `/p/<token>` read-only page with notes and "Save to my plans" | ✅ Live |
| _(no ticket)_ M5 | Storage migration `wtglg.v1` → `wtglg.v2`; legacy `pl_<slug>` stops resolved to real place ids on first sync | ✅ Live |
| _(no ticket)_ | Old query-string share links (`/plans/shared?name=&stops=`) still work; used as the offline fallback link | ✅ Live |
| _(later)_ | Route optimisation, accounts claiming guest plans, cross-device sync | 📋 Planned |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (client components) | localStorage store (`wtglg.v2`), background sync, add/remove buttons, My plans, plan detail |
| `web` (Server Action) | `syncPlansAction` in `web/src/app/plans/actions.ts`: deletes, upserts, returns the guest's plans |
| `web` (server components) | `/p/[token]` (shared plan by token), `/plans/shared` (legacy query-string link) |
| Postgres | `plans`, `plan_items` (owned by `guests`) |
| Google Maps | Navigation and routes via URL hand-off (no API key) |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — add, edit, sync, route, share, copy
- [Roles](./roles.md) — what visitors and staff can do
- [Business rules](./business-rules.md) — rules, limits, edge cases, known gaps
- [Troubleshooting](./troubleshooting.md) — sync, share and legacy-data failure modes

## Related domains

- [guest-sessions](../guest-sessions/README.md) — plans on the server belong to the anonymous guest (`wtg_guest` cookie)
- [discovery](../discovery/README.md) — place cards and place pages host the add buttons
- [places](../places/README.md) — plan items point at places; only approved places are kept and shown
- [cities](../cities/README.md) — older plans belong to one destination; My places spans cities
