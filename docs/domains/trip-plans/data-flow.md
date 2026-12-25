# Trip plans — data flow

Plans are edited client-side: `web/src/lib/plans/store.ts` reads and writes one localStorage entry, `wtglg.v2` = `{ guestId, plans: Plan[], deleted: string[] }` (the local `guestId` is vestigial and never sent). Components subscribe with `useSyncExternalStore`; the server snapshot is empty, so plan UI renders nothing until hydrated. Every local change is also synced to the server in the background.

## 1. Add a place

```mermaid
sequenceDiagram
  participant V as Visitor
  participant B as AddButton / PlaceActions
  participant S as plans/store
  participant LS as localStorage wtglg.v2

  V->>B: tap "+" or "Add to plan"
  B->>S: addToPlan(toPlanItem(place), destinationName)
  S->>LS: read
  alt no plan for this destination
    S->>S: createPlan("<Destination> trip", destinationSlug, [item]) (UUID id)
  else latest-updated plan for the destination
    S->>S: already there (sameItem)? upgrade a legacy id, else append if < 50 stops
  end
  S->>LS: write, notify listeners, scheduleSync (1.5 s)
  B-->>V: toast "Added to <plan>" + "View plan"
```

Removing via the "✓" on a card calls `removeFromPlan(plan.id, item)` on the first plan (in any destination) that contains the place.

## 2. Edit a plan

`/plans/[planId]` finds the plan by id. Until the first sync finishes it shows "Loading your plan…"; after that, a missing plan shows "Plan not found". Rename on blur/Enter (blank names are ignored), reorder by drag and drop (`reorderItems`) or up/down (`moveItem`), add or edit a note per stop (`setNote`, ≤ 280 chars), remove, delete (then go to `/plans`). Every change bumps `updatedAt`, which decides both which plan `addToPlan` uses next and which version wins a sync.

## 3. Background sync

```mermaid
sequenceDiagram
  participant S as plans/store (browser)
  participant A as syncPlansAction
  participant G as lib/guests/session
  participant P as lib/plans/server
  participant DB as Postgres

  S->>S: on load, on each change (debounced 1.5 s), on "online"
  S->>A: { plans: PlanInput[], deleted: ids }
  alt nothing to write
    A->>G: getGuestId() (read-only)
    A->>P: listPlans(guestId) or []
  else
    A->>G: getGuestId() ?? (IP limit 20 / 10 min, then ensureGuest(): guests row + wtg_guest cookie)
    A->>P: deletePlan(guestId, id) for each deleted
    A->>P: syncPlans(guestId, plans)
    P->>P: zod-validate (UUID ids, ≤ 50 stops, notes ≤ 280); skip invalid; 60 writes/min per guest
    P->>DB: load existing ids → new (room under 100), mine and newer → write, other guest's → rejected
    P->>DB: resolve stops (id, else destination/slug) to approved places; transaction: upsert plan (new share token if new), replace plan_items
    P->>DB: listPlans(guestId) (approved stops only)
  end
  A-->>S: { ok, plans, rejected } or { ok: false, reason }
  S->>S: mergeServerPlans (last write wins per plan, restore server-only plans unless deleted here)
  S->>S: rejected ids → new UUID, sync again
  S->>S: on failure: SyncNote shown, retry in 30 s
```

- One request is in flight at a time; changes made meanwhile trigger another sync when it returns.
- The first sync after the v1 → v2 migration resolves legacy `pl_*` stops and gives each plan its share token.

## 4. Route to Google Maps

```mermaid
sequenceDiagram
  participant D as PlanDetail / shared pages
  participant M as lib/maps.routeUrls
  participant G as Google Maps

  D->>M: plan.items (lat/lng in plan order)
  alt 1 stop
    M-->>D: [dir?api=1&destination=lat,lng] (from visitor's location)
  else 2..11 stops
    M-->>D: [origin=first, waypoints=middle (|-joined), destination=last]
  else more than 11
    M-->>D: several URLs of up to 11 stops; each part starts at the previous part's last stop
  end
  D-->>G: "Open route in Google Maps" or "Open route part i of n (stops a–b)" (new tab)
```

The place page's "Navigate" uses `directionsUrl(item)` directly.

## 5. Share and copy

```mermaid
sequenceDiagram
  participant A as Owner (PlanDetail)
  participant R as Recipient
  participant T as /p/[token] (server)
  participant P as lib/plans/server.getSharedPlan
  participant C as CopyPlanButton
  participant LS as Recipient localStorage

  A->>A: "Share plan" → ensureShareUrl: syncNow()
  alt synced and plan has a token
    A->>A: copy /p/<token>
  else offline
    A->>A: copy /plans/shared?name=<name>&stops=<dest/slug>,… (no notes)
  end
  R->>T: open /p/<token>
  T->>P: getSharedPlan(token) (format check, then lookup)
  P-->>T: name, destination, approved stops with notes (no guest identity)
  T-->>R: read-only list + notes + "Save to my plans" + route parts (noindex)
  R->>C: Save to my plans
  C->>LS: createPlan(name, first stop's destination, shown snapshots)
  C-->>R: navigate to /plans/<newId> (synced like any other plan)
```

Legacy query-string links (`/plans/shared?name=&stops=`) still resolve: name ≤ 80 chars (default "Shared plan"), refs deduped, first 20, only `dest/slug` refs, one `getPlacesByRefs` query (approved places in active destinations), "This plan link is empty" when nothing resolves.
