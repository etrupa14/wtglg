# Trip plans — architecture

```mermaid
flowchart LR
  subgraph Browser
    LS[("localStorage<br/>key wtglg.v1<br/>{guestId, plans[]}")]
    Store["lib/plans/store.ts<br/>usePlans, addToPlan, moveItem…"]
    Add["AddButton (cards)"]
    Act["PlaceActions (place page bar)"]
    Link["PlansLink (header)"]
    My["/plans → MyPlans"]
    Detail["/plans/[planId] → PlanDetail"]
    Copy["CopyPlanButton"]
  end
  subgraph Server
    Shared["/plans/shared (server component)"]
    Data["lib/data getPlace"]
    DB[("Postgres places<br/>plans / plan_items (unused)")]
  end
  Maps["lib/maps.ts<br/>directionsUrl, routeUrls"]
  GM["Google Maps"]

  Add --> Store
  Act --> Store
  Link --> Store
  My --> Store
  Detail --> Store
  Copy --> Store
  Store <--> LS
  Detail --> Maps
  Act --> Maps
  Shared --> Data --> DB
  Shared --> Maps
  Shared --> Copy
  Maps --> GM
```

## web

| Component | Path | Responsibility |
|---|---|---|
| Plan store | `web/src/lib/plans/store.ts` | `PlanItem`/`Plan` types; localStorage read/write under `wtglg.v1`; `useSyncExternalStore` hooks (`usePlans`, `useHydrated`); `createPlan`, `addToPlan`, `removeFromPlan`, `moveItem`, `renamePlan`, `deletePlan`, `isInAnyPlan`, `planForDestination`, `shareUrl`. Cross-tab sync via the `storage` event |
| Plan item snapshot | `web/src/components/plan-item.ts` | `toPlanItem(place)`: placeId, slug, destinationSlug, name, category, tone, lat, lng |
| Add button | `web/src/components/AddButton.tsx` | "+"/"✓" toggle on place cards (`PlaceCard`); adds to or removes from the plan; toast with "View plan" |
| Place actions | `web/src/components/PlaceActions.tsx` | Sticky bar on the place page: Navigate (Google Maps) and Add to plan / In your plan |
| Plans link | `web/src/components/PlansLink.tsx` | Header "My plans" with a count badge (used in `AppHeader`) |
| My plans page | `web/src/app/plans/page.tsx`, `MyPlans.tsx` | List of plans with stop count and first 3 stop names; empty state |
| Plan detail | `web/src/app/plans/[planId]/page.tsx`, `PlanDetail.tsx` | Rename, reorder, remove, straight-line distance between stops, copy share link, route buttons, delete |
| Shared plan | `web/src/app/plans/shared/page.tsx` | Server-rendered read-only plan from `?name=&stops=`; resolves stops via `getPlace`; one route button |
| Copy plan | `web/src/app/plans/shared/CopyPlanButton.tsx` | "Save to my plans" → `createPlan` with fresh snapshots → navigates to the new plan |
| Maps helpers | `web/src/lib/maps.ts` | `directionsUrl`, `routeUrls` (split at `MAX_WAYPOINTS = 9`), `distanceKm` (haversine), `formatDistance` |
| Server tables (unused) | `web/src/db/schema.ts` | `plans` (id, guest_id → guests cascade, destination_id, name, unique share_token, timestamps), `plan_items` (plan_id, place_id, position, note; PK plan_id+place_id; cascade on plan and place delete) |

## External dependencies

- **Google Maps URLs** (`https://www.google.com/maps/dir/?api=1…`) — no API key, no billing.
- **localStorage** — the only persistence today; per browser, per device.

## Tests

- `web/src/lib/maps.test.ts` — directions URL, route ordering, 9-waypoint split, distance formatting.
- `web/e2e/visitor.spec.ts` — add to plan from a place page, plan named "Siargao trip", Navigate link; plans survive a reload.
- No unit tests for `store.ts` or the shared-plan page.
