# Discovery — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | Public pages show only approved places in active destinations, and only approved photos. | `queryPublicPlaces` (`web/src/lib/data/index.ts`) | Plan §1. Tests: `web/src/lib/data/index.test.ts`, e2e "places waiting for review are never shown". |
| BR-2 | A destination page exists for an active destination (even with no approved places yet, then an empty state); a place page only when both the destination and the place pass BR-1, and the place belongs to that destination. Otherwise the shared 404 page. | `getDestination`, `getPlace`, `notFound()` in the pages | Test "only finds a place under its own destination". |
| BR-3 | Place order in a destination: places with a photo first, then oldest `published_at`, then name. Photos: cover first, then `sort_order`, then upload time. | `queryPublicPlaces` | "The list sells with pictures." |
| BR-4 | Filters: All, each category that has at least one place here (DB order, plural label), and "Hidden gems" if any place is tagged gem. The filter is a link (`?category=<slug>` / `gems`), so it can be shared; unknown values show the empty state. | `PlaceList` | |
| BR-5 | Home quick picks: the 4 destinations with the most approved places. Combobox: max 6 options; word-prefix match on name first, then substring of name, then province; ties broken by place count. Accents ignored. | `web/src/app/page.tsx`, `WhereTo` | |
| BR-6 | Free text with no destination match does not search addresses; it shows "We don't search addresses yet. Try a city, or use your location." | `WhereTo` | Address search / geocoding is a later item (plan §6). |
| BR-7 | Nearby on a place page: the 4 closest other approved places in the same destination, straight-line distance. | `[city]/[place]/page.tsx` | |
| BR-8 | Near me: within 60 km, nearest first, at most 30, computed in the browser; location not sent to the server. | `NearMe.tsx` (`RADIUS_KM = 60`) | Privacy. |
| BR-9 | Navigate opens Google Maps directions from the visitor's current location to the place's coordinates: `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>`. Plans split routes after 9 waypoints. | `web/src/lib/maps.ts` | Plan §2: no API key, no cost. Tests: `maps.test.ts`, e2e. |
| BR-10 | Every visitor read is `"use cache"` with a tag; staff changes to public content expire the tags immediately after commit; `cacheLife` (minutes; hours for categories) is the safety net. | `lib/data`, `revalidatePublicData` | Fast prerendered pages without stale data after moderation. |
| BR-11 | During `next build` only, a failed or slow (>8 s) query degrades to an empty result with a warning; at runtime it throws. | `read()` in `lib/data` | Docker image builds have no DB; outages must not be cached as "empty". Test "build without a usable database". |
| BR-12 | `generateStaticParams` never returns an empty list: with nothing to prerender it returns one `__placeholder__` param, whose page 404s. | `listDestinationParams`, `listPlaceParams`, `PLACEHOLDER_PARAM` | Cache Components rejects an empty `generateStaticParams`. |
| BR-13 | Photo credits are always shown on the place page, linked to the source page when known. | `[city]/[place]/page.tsx` | Photo rights / attribution (plan §2). |
| BR-14 | An old place URL (renamed or merged place) answers with a permanent redirect to the place's current `/<destination>/<slug>`, also when a merge moved it to another destination. Only published places in active destinations are redirect targets. | `getPlaceRedirect` in `lib/data`, `permanentRedirect` in `[city]/[place]/page.tsx` | Old links and saved plans keep working. |
| BR-15 | Destination and category admin changes expire the public cache like place changes: a destination change its own tag (old and new slug on a rename), a category change every destination plus `categories`. | `revalidatePublicData` in the admin actions | Activation, hiding and renames show at once. |

## Edge cases

- **Renamed or merged place**: the old URL redirects (BR-14), so links that keep the old slug still work. Plan stops are matched by place id, not slug; see trip-plans for how merged stops behave.
- **Changed destination slug**: every old URL under it 404s; no destination-level redirect exists.
- **Direct SQL and the seed** don't expire the public cache; visible after `cacheLife` expiry (categories can lag by hours).
- **`__placeholder__`** is a real path in the build output; `/__placeholder__` and `/__placeholder__/__placeholder__` return 404. If a destination were ever slugged `__placeholder__` it would be invalid anyway (`slugSchema` forbids underscores).
- **Build against an empty DB** prerenders a thin shell; real pages fill in on first request. A build against a DB that is up but slow (>8 s) also falls back silently, with only a `console.warn`.
- **Near me ships every approved place** in the page payload. Fine at sample scale; needs a server-side nearby query as the dataset grows. If the visitor is >60 km from every place they see "Nothing within 60 km yet".
- **Geolocation** needs HTTPS (or localhost); on plain HTTP in production the browser refuses and the visitor gets the "couldn't get your location" message.
- **Empty `area`** is left out: cards show only the category, the place page only the destination.
- **Category outside the launch list** (created in admin): `CategoryIcon` falls back to a map-pin icon; labels use the database name where the data layer supplies it (`placeCategoryName`), otherwise a readable form of the slug.
- **Branding**: the UI says "wtggrlg" (header wordmark, manifest, footer in `web/src/app/layout.tsx`); only internal names (the `wtglg.v2` localStorage key, the repo) keep the old name.

## Known gaps / planned

- Address search and geocoding (later).
- Collage-style place cards (UI backlog 2026-12-25): one main photo plus small previews, replacing the single cover in the feed.
- Map view (MapLibre, optional in MVP); top picks and recent photos sections (data functions exist, unused).
- Service worker for an installable, cached shell (manifest only today).

## Open questions

- Should the "popular" quick picks be curated (sort order) rather than by place count?
- Should staff see a preview of pending places on the public layout?
