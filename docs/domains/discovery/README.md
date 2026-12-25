# Discovery

> The visitor side of wtggrlg ("Where to go, get ready, let's go"): one question on the home screen — "Where to?" — then a photo-first feed of approved places in that destination, a category filter, a place page with photos, details, Navigate (Google Maps), Add to plan, "Add a photo" and "Suggest an edit or report a problem", and a "Near me" list sorted by distance. No login. Visitors only ever see **approved** places in **active** destinations. Pages are prerendered and cached, and refreshed on demand when staff change something public.

## Status

| Milestone / ticket | Description | Status |
|---|---|---|
| M3 | Home "Where to?" destination combobox, popular quick picks, Near me link (`web/src/app/page.tsx`, `WhereTo`) | ✅ Live (e2e) |
| M3 | Destination page: photo feed + category / hidden-gem filter in `?category=` (`web/src/app/[city]/page.tsx`, `PlaceList`, `PlaceCard`) | ✅ Live (e2e) |
| M3 | Place page: photo strip with credits, info, tags, Nearby, Navigate + Add to plan bar (`web/src/app/[city]/[place]/page.tsx`, `PlaceActions`) | ✅ Live (e2e) |
| M3 | Near me: browser geolocation, places within 60 km (`web/src/app/near/**`) | ✅ Live (no automated test) |
| M3 | DB-backed cached reads with tag revalidation and build-without-DB fallback (`web/src/lib/data/index.ts`) | ✅ Live (DB tests) |
| M3 | PWA manifest (`web/src/app/manifest.ts`) | ✅ Live (no service worker yet) |
| M3 | First deploy to AWS | 📋 Planned (see deploy domains) |
| _(later)_ | Address search / geocoding in "City or address" | 📋 Planned — input says "We don't search addresses yet" |
| _(UI backlog 2026-12-25)_ | Collage-style place cards (main photo + small previews, like an album post) | 📋 Planned |
| M4 / M6 | Place page contributions: "Add a photo" (`AddPhoto`), "Suggest an edit or report a problem" (`SuggestEditLink`), "Community pick" tag; header link to `/suggest` (`AppHeader`). Flows live in the photos and community-submissions domains | ✅ Live |
| _(no ticket)_ | Old place URLs (renamed/merged places) redirect permanently via `slug_redirects` (`getPlaceRedirect`) | ✅ Live (DB tests) |
| _(gap)_ | Map view (MapLibre), "top picks" and "recent photos" sections | ❌ Not implemented (`listTopPicks`, `listRecentPhotos` exist, no page uses them) |

## Apps involved

| App | Role in this feature |
|---|---|
| `web/` public routes (`/`, `/[city]`, `/[city]/[place]`, `/near`) | Server components read cached data; small client components for search, filters, geolocation, plan buttons and "Add a photo" |
| Postgres + PostGIS | Approved places, photos, destinations, categories |
| Google Maps (URL only) | Navigate hand-off, no API key |

## Docs

- [Architecture](./architecture.md) — routes, components, data layer
- [Data flow](./data-flow.md) — page render, caching and revalidation, build without DB, near me
- [Roles](./roles.md) — guest vs staff
- [Business rules](./business-rules.md) — visibility, ordering, filters, caching, edge cases
- [Configuration](./configuration.md) — cache profiles, env vars
- [Troubleshooting](./troubleshooting.md) — stale pages, 404s, build warnings

## Related domains

- [places](../places/README.md) — what is shown and when it becomes public
- [cities](../cities/README.md) — the picker lists destinations
- [place-identity](../place-identity/README.md) — URL slugs and (future) redirects
- photos — approved photos, cover first, credits
- trip-plans — Add to plan, route links (`web/src/lib/maps.ts`)
