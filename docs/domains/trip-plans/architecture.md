# Trip plans — architecture

```mermaid
flowchart LR
  subgraph Browser
    LS[("localStorage<br/>key wtglg.v2<br/>{guestId, plans[], deleted[]}")]
    Store["lib/plans/store.ts<br/>usePlans, addToPlan, reorderItems,<br/>setNote, scheduleSync, syncNow…"]
    Model["lib/plans/model.ts<br/>parseState (v1→v2), mergeServerPlans,<br/>sameItem, reorder, totalDistanceKm"]
    Add["AddButton (cards)"]
    Act["PlaceActions (place page bar)"]
    Link["PlansLink (header)"]
    My["/plans → MyPlans + SyncNote"]
    Detail["/plans/[planId] → PlanDetail"]
    Copy["CopyPlanButton"]
  end
  subgraph Server
    Action["app/plans/actions.ts<br/>syncPlansAction (Server Action)"]
    Guest["lib/guests/session.ts<br/>getGuestId / ensureGuest"]
    Srv["lib/plans/server.ts<br/>syncPlans, deletePlan, listPlans, getSharedPlan"]
    Token["/p/[token] (server component)"]
    Shared["/plans/shared (legacy, server component)"]
    Data["lib/data getPlacesByRefs"]
    DB[("Postgres<br/>plans, plan_items, places, guests")]
  end
  Maps["lib/maps.ts<br/>directionsUrl, routeUrls, distanceKm"]
  GM["Google Maps"]

  Add --> Store
  Act --> Store
  Link --> Store
  My --> Store
  Detail --> Store
  Copy --> Store
  Store --> Model
  Store <--> LS
  Store -- "debounced 1.5 s" --> Action
  Action --> Guest
  Action --> Srv --> DB
  Guest --> DB
  Token --> Srv
  Token --> Copy
  Shared --> Data --> DB
  Shared --> Copy
  Detail --> Maps
  Act --> Maps
  Token --> Maps
  Shared --> Maps
  Maps --> GM
```

## web

| Component | Path | Responsibility |
|---|---|---|
| Plan types and limits | `web/src/lib/plans/types.ts` | `PlanItem`, `Plan` (UUID id, optional `shareToken`), `PlanInput` (what the browser sends), `SyncResult`, `SharedPlan`; `MAX_PLANS = 50`, `MAX_ITEMS = 50`, `MAX_NAME = 80`, `MAX_NOTE = 280` |
| Plan model (pure) | `web/src/lib/plans/model.ts` | `parseState` (reads v1 or v2 defensively; short v1 ids get a UUID; duplicate stops collapsed), `mergeServerPlans` (last write wins per plan), `sameItem` (database id, or `destinationSlug/slug` for legacy `pl_*` items), `dedupeItems`, `reorder`, `totalDistanceKm`, `routePartLabel` |
| Plan store (client) | `web/src/lib/plans/store.ts` | localStorage under `wtglg.v2` (migrates `wtglg.v1` once); `useSyncExternalStore` hooks (`usePlans`, `useHydrated`, `useSyncStatus`); actions `createPlan`, `addToPlan`, `removeFromPlan`, `moveItem`, `reorderItems`, `setNote`, `renamePlan`, `deletePlan`, `isInAnyPlan`, `planForDestination`, `shareUrl`, `ensureShareUrl`, `syncNow`. Background sync: debounced 1.5 s, one request in flight, retry every 30 s on failure and on the `online` event. Cross-tab updates via the `storage` event |
| Sync action | `web/src/app/plans/actions.ts` | `syncPlansAction({ plans, deleted })`: read-only when there is nothing to write (never creates a guest); otherwise `ensureGuest()` (new guests capped at 20 per IP per 10 min), deletes, then `syncPlans`. Returns `{ ok: true, plans, rejected }` or `{ ok: false, reason: "limited" \| "invalid" }` |
| Plan server | `web/src/lib/plans/server.ts` | `syncPlans` (validate with zod, last-write-wins upsert, ownership check, resolve stops to approved places, transaction), `deletePlan`, `listPlans`, `getSharedPlan`, `newShareToken` (16 random bytes, base64url). Writes rate-limited to 60/min per guest; at most 100 plans per guest on the server |
| Guest session | `web/src/lib/guests/session.ts` | `getGuestId()` (read-only, safe in pages), `ensureGuest()` (creates the `guests` row and `wtg_guest` cookie; actions only). See [guest-sessions](../guest-sessions/architecture.md) |
| Sync note | `web/src/app/plans/SyncNote.tsx` | Shows "Couldn't reach the server just now…" only when the last sync failed |
| Plan item snapshot | `web/src/components/plan-item.ts` | `toPlanItem(place)`: placeId, slug, destinationSlug, name, category, tone, lat, lng |
| Add button | `web/src/components/AddButton.tsx` | "+"/"✓" toggle on place cards (`PlaceCard`); adds to or removes from the plan; toast with "View plan" |
| Place actions | `web/src/components/PlaceActions.tsx` | Sticky bar on the place page: Navigate (Google Maps) and Add to plan / In your plan |
| Plans link | `web/src/components/PlansLink.tsx` | Header "My plans" with a count badge (used in `AppHeader`) |
| My plans page | `web/src/app/plans/page.tsx`, `MyPlans.tsx` | List of plans with stop count and first 3 stop names; waits for the first sync before showing the empty state |
| Plan detail | `web/src/app/plans/[planId]/page.tsx`, `PlanDetail.tsx` | Rename, drag-and-drop and up/down reorder, remove, per-stop notes, straight-line distance per leg and in total, "Share plan" (syncs first, copies `/p/<token>`), one button per route part, delete |
| Shared plan (token) | `web/src/app/p/[token]/page.tsx` | Server-rendered read-only plan by share token, with notes; approved places only; `noindex`; "Save to my plans"; route parts |
| Shared plan (legacy link) | `web/src/app/plans/shared/page.tsx` | Read-only plan from `?name=&stops=`; at most 20 stops (`MAX_STOPS`), resolved in one query via `getPlacesByRefs`; no notes |
| Copy plan | `web/src/app/plans/shared/CopyPlanButton.tsx` | "Save to my plans" → `createPlan` with the shown snapshots → navigates to the new plan (used by both shared pages) |
| Maps helpers | `web/src/lib/maps.ts` | `directionsUrl`, `routeUrls` (split at `MAX_WAYPOINTS = 9`), `distanceKm` (haversine), `formatDistance` |
| Server tables | `web/src/db/schema.ts` | `plans` (id uuid, guest_id → guests cascade, destination_id → destinations set null, name, unique share_token, timestamps), `plan_items` (plan_id, place_id, position, note; PK plan_id+place_id; cascade on plan and place delete) |

## External dependencies

- **Google Maps URLs** (`https://www.google.com/maps/dir/?api=1…`) — no API key, no billing.
- **localStorage** — where plans are edited; per browser, per origin.
- **Postgres** — backup and share copy of each plan, keyed by the guest cookie.

## Tests

- `web/src/lib/plans/model.test.ts` — item matching (incl. legacy `pl_*`), v1 → v2 parsing, malformed data, last-write-wins merge, reorder, distance sum, route part labels.
- `web/src/lib/plans/server.test.ts` — stores ordered stops and notes with a share token; stable token across edits; legacy stop resolution; unapproved places dropped; last write wins; timestamps capped at now; other guests' plans rejected; invalid plans skipped; default name; write rate limit; listing; delete; shared plan by token (approved only, no guest identity); token format.
- `web/src/lib/maps.test.ts` — directions URL, route ordering, 9-waypoint split, distance formatting.
- `web/e2e/visitor.spec.ts` — add to plan from a place page, plan named "Siargao trip", Navigate link; plans survive a reload.
- No unit tests for `store.ts` (browser sync loop) or the shared pages.
