# Trip plans

> Visitors collect places into a plan for a destination ("Siargao trip"), reorder the stops, and open the whole route in Google Maps — without logging in. Plans can be shared by link; the person opening it can save a copy to their own plans. Today plans live only in the visitor's browser (localStorage); server-side plans with share tokens are planned for M5.

## Status

| Ticket | Description | Status |
|---|---|---|
| _(no ticket)_ | Add/remove a place to the destination's plan (heart/"+" on cards, "Add to plan" on the place page) | ✅ Live (browser only) |
| _(no ticket)_ | My plans list, plan detail: rename, reorder (up/down), remove, delete | ✅ Live (browser only) |
| _(no ticket)_ | Google Maps route link in plan order, split at 9 waypoints | ✅ Live |
| _(no ticket)_ | Share link (stops in the query string) + "Save to my plans" | ✅ Live |
| _(no ticket)_ M5 | Server-stored plans (`plans`, `plan_items` tables) owned by a guest, `share_token` links at `/p/<token>` | 📋 Planned (tables exist, unused) |
| _(no ticket)_ | Drag-and-drop ordering (plan says drag-and-drop; UI uses up/down buttons) | ❌ Not implemented |
| _(later)_ | Route optimisation, offline plans, per-stop notes | 📋 Planned |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (client components) | localStorage store, add/remove buttons, My plans, plan detail |
| `web` (server components) | Shared-plan page resolves `destination/slug` stops from the database |
| Google Maps | Navigation and routes via URL hand-off (no API key) |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — add, edit, route, share, copy
- [Roles](./roles.md) — what visitors and staff can do
- [Business rules](./business-rules.md) — rules, edge cases, decisions
- [Troubleshooting](./troubleshooting.md) — legacy `pl_*` items and other failure modes

## Related domains

- [guest-sessions](../guest-sessions/README.md) — plans belong to the anonymous guest (today: a guest id in localStorage)
- [discovery](../discovery/README.md) — place cards and place pages host the add buttons
- [places](../places/README.md) — plan items point at places; shared links resolve by destination + slug
- [cities](../cities/README.md) — one default plan per destination
