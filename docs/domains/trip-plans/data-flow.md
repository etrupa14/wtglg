# Trip plans — data flow

All plan state is client-side: `web/src/lib/plans/store.ts` reads and writes one localStorage entry, `wtglg.v1` = `{ guestId, plans: Plan[] }`. Components subscribe with `useSyncExternalStore`; the server snapshot is empty, so plan UI renders nothing until hydrated.

## 1. Add a place

```mermaid
sequenceDiagram
  participant V as Visitor
  participant B as AddButton / PlaceActions
  participant S as plans/store
  participant LS as localStorage wtglg.v1

  V->>B: tap "+" or "Add to plan"
  B->>S: addToPlan(toPlanItem(place), destinationName)
  S->>LS: read
  alt no plan for this destination
    S->>S: createPlan("<Destination> trip", destinationSlug, [item]) (8-char id)
  else latest-updated plan for the destination
    S->>S: append item unless placeId already in it
  end
  S->>LS: write (guestId created on first write) and notify listeners
  B-->>V: toast "Added to <plan>" + "View plan"
```

Removing via the "✓" on a card calls `removeFromPlan(plan.id, placeId)` on the first plan (in any destination) that contains that `placeId`.

## 2. Edit a plan

`/plans/[planId]` finds the plan by id in localStorage ("Plan not found — plans are saved on the device they were made on" otherwise). Rename on blur/Enter (blank names are ignored), move up/down (swap with neighbour), remove, delete (then go to `/plans`). Every change bumps `updatedAt`, which decides which plan `addToPlan` uses next. Items render from their **snapshot** (name, category, tone, slug) — nothing is fetched.

## 3. Route to Google Maps

```mermaid
sequenceDiagram
  participant D as PlanDetail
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
  D-->>G: "Open route in Google Maps" or "Open route part i of n" (new tab)
```

The place page's "Navigate" uses `directionsUrl(item)` directly.

## 4. Share and copy

```mermaid
sequenceDiagram
  participant A as Owner (PlanDetail)
  participant R as Recipient
  participant P as /plans/shared (server)
  participant D as lib/data.getPlace
  participant C as CopyPlanButton
  participant LS as Recipient localStorage

  A->>A: copy shareUrl → /plans/shared?name=<name>&stops=<dest/slug>,<dest/slug>…
  R->>P: open link
  P->>P: name ≤80 chars (default "Shared plan"); first 50 stops
  P->>D: getPlace(dest, slug) per stop (approved places in active destinations only)
  P->>P: drop unresolved stops; empty → "This plan link is empty"
  P-->>R: read-only list + "Save to my plans" + one "Open route in Google Maps" (routeUrls(items)[0])
  R->>C: Save to my plans
  C->>LS: createPlan(name, first stop's destination, fresh snapshots with DB ids)
  C-->>R: navigate to /plans/<newId>
```

The share link carries `destination/slug` references, not place ids or a token, so it works without a server-side plan and always shows current, approved place data.

## Planned (M5)

Per `docs/plans/mvp-build-plan.md`: plans stored in `plans`/`plan_items` and owned by a server guest (cookie), an unguessable `share_token` link at `/p/<shareToken>` (read-only, "copy to my plans") that doubles as a recovery path, and claiming by accounts later. None of this is wired yet.
