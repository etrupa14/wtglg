# Discovery — architecture

```mermaid
flowchart TB
  subgraph routes["web/src/app (server components)"]
    Home["page.tsx  /"]
    City["[city]/page.tsx  /siargao"]
    Place["[city]/[place]/page.tsx  /siargao/bahay-kape"]
    Near["near/page.tsx  /near"]
    NF["not-found.tsx"]
  end
  subgraph client["Client components"]
    WhereTo["components/WhereTo.tsx"]
    PlaceList["components/PlaceList.tsx"]
    NearMe["app/near/NearMe.tsx"]
    Actions["components/PlaceActions.tsx"]
    Add["components/AddButton.tsx"]
  end
  Card["components/PlaceCard.tsx (server)"]
  Photo["components/PhotoView.tsx"]
  Data["lib/data/index.ts\n'use cache' reads"]
  Maps["lib/maps.ts\ndirectionsUrl, distanceKm"]
  Plans["lib/plans/store.ts (localStorage)"]
  DB[("Postgres")]
  GMaps["Google Maps URL"]

  Home --> Data --> DB
  City --> Data
  Place --> Data
  Near --> Data
  Home --> WhereTo
  City --> PlaceList --> Card
  Place --> Card
  Place --> Actions
  Near --> NearMe --> Card
  Card --> Photo
  Card --> Add --> Plans
  Actions --> Plans
  Actions --> Maps --> GMaps
  NearMe --> Maps
  Place --> Maps
```

## Routes

| Route | Path | Responsibility |
|---|---|---|
| Home | `web/src/app/page.tsx` | `listDestinations()`; popular = top 4 by `placeCount`; renders `WhereTo` |
| Destination | `web/src/app/[city]/page.tsx` | `generateStaticParams` → `listDestinationParams`; `getDestination` (404 if null); `listPlaces(city)` + `listCategories()`; renders cards on the server and passes them to `PlaceList` keyed by id; metadata from name + tagline |
| Place | `web/src/app/[city]/[place]/page.tsx` | `generateStaticParams` → `listPlaceParams`; `getDestination` + `getPlace` (404 if either null); photo strip with credit links; tags; info list; 4 nearest places in the same destination; `PlaceActions` bar |
| Near me | `web/src/app/near/page.tsx`, `NearMe.tsx` | Sends **all** approved places to the browser; the browser gets the position, filters ≤60 km, sorts, shows up to 30. Location never leaves the device. |
| Not found | `web/src/app/not-found.tsx` | "We couldn't find that place — It may not be approved yet, or the link is wrong." |
| Manifest | `web/src/app/manifest.ts` | PWA name/colours, `display: standalone` |
| Root layout | `web/src/app/layout.tsx` | Header, Plus Jakarta Sans, sample-data footer |

## Components

| Component | Path | Responsibility |
|---|---|---|
| `WhereTo` | `web/src/components/WhereTo.tsx` | Accessible combobox over active destinations (client-side match on name words, name, province; ties by place count; max 6); Enter goes to the active option; free text with no match shows "We don't search addresses yet"; quick-pick links; Near me link |
| `PlaceList` | `web/src/components/PlaceList.tsx` | Filter chips (All, categories present in this destination, Hidden gems if any) as links to `?category=`; tag chips with their 16 px icons; empty states with the wtg brand pose: "Nothing here for that yet. Try another filter." or, with no places at all, "Nothing around here yet. Know a spot? Suggest it." (links to /suggest). Cards show "Owner verified" (store icon) under the name when the business approved its page. Uses `useSearchParams`, so the page wraps it in `<Suspense>` with an unfiltered fallback. |
| `PlaceCard` | `web/src/components/PlaceCard.tsx` | Cover photo (first approved photo) or tinted placeholder, gem/community badge, Add button on the photo, name + `category · area` (or a distance detail) |
| `PhotoView` | `web/src/components/PhotoView.tsx` | `<img>` (lazy unless eager) or placeholder with the category icon |
| `PhotoStrip` | `web/src/components/PhotoStrip.tsx` | The sideways photo row (place page, business preview). Touch swipes it; a mouse drags it or uses the arrows, which only show on devices with a mouse and when there is more to see; focus it to scroll with the keyboard |
| `PlaceActions` | `web/src/components/PlaceActions.tsx` | Sticky bar: Navigate (`directionsUrl`), Add to plan / In your plan, toast |
| `plan-item.ts` | `web/src/components/plan-item.ts` | Snapshot of a place kept in a plan |
| Map helpers | `web/src/lib/maps.ts` | `directionsUrl`, `routeUrls` (≤9 waypoints per link), `distanceKm`, `formatDistance` |

## Data layer (`web/src/lib/data/index.ts`)

| Function | Cache | Returns |
|---|---|---|
| `listDestinations()` | `cacheLife("minutes")`, tag `places` | Active destinations (`placeCount` may be 0) |
| `getDestination(slug)` | `minutes`, tag `destination:<slug>` | Same filter, one row or null |
| `listCategories()` | `cacheLife("hours")`, tag `categories` | All categories by `sort_order`, name |
| `listPlaces(slug?)` | `minutes`, tag `destination:<slug>` or `places` | Approved places in active destinations with approved photos |
| `getPlace(dest, slug)` | `minutes`, tag `destination:<dest>` | One place or null |
| `getPlacesByRefs(refs)` | `minutes`, tag `destination:<dest>` per referenced destination | Many places in one query (shared plans), in ref order, unknown/unpublished/duplicate refs dropped |
| `getPlaceRedirect(dest, oldSlug)` | `minutes`, tags of the old and the target destination | Current `{ destinationSlug, slug }` of a renamed/merged published place, or null |
| `listTopPicks(limit)` / `listRecentPhotos(limit)` | `minutes`, `places` | Tagged places / first photo per place — unused by pages |
| `listDestinationParams()` / `listPlaceParams()` | via the above | Static params, placeholder when empty |
| `revalidatePublicData(slugs)` | — | `revalidateTag(tag, { expire: 0 })` for `places`, `categories` and each `destination:<slug>` |

`queryPublicPlaces` does two queries (places joined to destinations and categories, then photos `IN (...)`), no N+1. Photo URLs via `photoSrc` (`web/src/lib/photos/url.ts`): absolute keys as-is (Wikimedia sample), otherwise `PHOTO_PUBLIC_BASE_URL` + variant key (960 px target).

## External dependencies

- Google Maps directions URLs (no key, no billing).
- Browser Geolocation API (`/near`).
- `next.config.ts`: `cacheComponents: true`, `output: "standalone"`.
