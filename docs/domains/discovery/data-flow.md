# Discovery — data flow

## 1. Visitor picks a destination and opens a place

```mermaid
sequenceDiagram
  actor V as Visitor
  participant H as / (Home)
  participant W as WhereTo (client)
  participant C as /[city]
  participant P as /[city]/[place]
  participant D as lib/data ("use cache")
  participant DB as Postgres
  V->>H: GET /
  H->>D: listDestinations()
  D->>DB: active AND approved-place count > 0 (cache miss only)
  H-->>V: hero + combobox + top-4 quick picks
  V->>W: types "sia"
  W-->>V: options filtered in the browser
  V->>C: GET /siargao
  C->>D: getDestination("siargao")
  alt null (inactive / no approved places / unknown)
    C-->>V: 404 page
  end
  C->>D: listPlaces("siargao"), listCategories()
  C-->>V: filter chips + PlaceCards (with-photo places first)
  V->>C: tap "Cafés" -> /siargao?category=cafe (client filter, no refetch)
  V->>P: GET /siargao/bahay-kape
  P->>D: getDestination + getPlace
  P->>D: listPlaces("siargao") for Nearby (4 nearest by haversine)
  P-->>V: photos, info, Nearby, Navigate + Add to plan, Add a photo, Suggest an edit
  V->>V: Navigate -> google.com/maps/dir/?api=1&destination=lat,lng (new tab)
  V->>V: Add to plan -> localStorage plan "Siargao trip" + toast (synced to the server in the background)
```

## 2. Cache and revalidation

```mermaid
sequenceDiagram
  participant Staff as Place / photo service, destination / category admin action
  participant DB as Postgres
  participant R as revalidatePublicData
  participant Cache as Next cache (tags)
  participant Page as Public page
  Staff->>DB: COMMIT
  Staff->>R: [destination slugs]
  R->>Cache: revalidateTag("places", {expire: 0})
  R->>Cache: revalidateTag("categories", {expire: 0})
  R->>Cache: revalidateTag("destination:<slug>", {expire: 0})
  Page->>Cache: next request: miss -> re-run query -> cache again
```

- Tags: `places` covers cross-destination lists (home, near me, place params); `destination:<slug>` covers one destination's page, places and detail pages.
- `expire: 0` means the next request sees the change (read-your-own-writes), not stale-while-revalidate.
- Callers: the place service (approve, edit approved, merge, create+approve), the photo service (status, cover), destination actions (the destination's tag, and the old slug's on a rename) and category actions (every destination).
- Paths that **don't** revalidate public tags: seed script, direct SQL. Those rely on `cacheLife` expiry.

## 3. Build without a database

```mermaid
sequenceDiagram
  participant B as next build (NEXT_PHASE=phase-production-build)
  participant D as lib/data read()
  participant DB as Postgres (absent / empty / slow)
  B->>D: generateStaticParams -> listDestinationParams / listPlaceParams
  D->>D: lazy import("@/db") (throws if DATABASE_URL unset)
  D->>DB: query raced against an 8 s timeout
  alt error or timeout
    D-->>B: buildFallback ([]) + console.warn "[data] database unavailable during build..."
  end
  B->>B: empty list -> [{ city: "__placeholder__" }] / [{ city, place: "__placeholder__" }]
  B->>B: prerender placeholder page -> getDestination returns null -> notFound()
```

At runtime (`NEXT_PHASE` is anything else) the same failure throws, so an outage is never cached as "no places". Real destinations and places not known at build time render on first request and are then cached.

## 4. Near me

```mermaid
sequenceDiagram
  actor V as Visitor
  participant N as /near (server)
  participant NM as NearMe (client)
  N->>N: listPlaces() (all approved) + listDestinations() (names)
  N-->>NM: places, destination names
  NM->>V: geolocation prompt (timeout 10 s, maximumAge 5 min)
  alt denied / unsupported / timeout
    NM-->>V: "We couldn't get your location..." + pick a destination link
  else position
    NM->>NM: haversine, keep <= 60 km, sort, first 30
    NM-->>V: cards with "Category · 1.2 km away" or "Nothing within 60 km yet"
  end
```

The position stays in the browser. The page comment notes that with a larger dataset this should become a POST to a nearby-places endpoint, still without logging the location.
