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

### Places-first update (2026-12-26)

| Item | Description | Status |
|---|---|---|
| Home intents | "What are you after?" buttons: Eat · Coffee · Date · Catch a gig · Play · Shop (`INTENTS` in `web/src/lib/topics.ts`). With a city/neighbourhood typed in → `/near?intent=…&from=pasig/buting`; empty → near you | ✅ Live (e2e) |
| Combobox | Searches cities and neighbourhoods (name or alias) | ✅ Live |
| `/near` | `?from=city`, `city/neighbourhood` or `city/place`: server-side PostGIS distance across city borders (`listNearbyPlaces`, 15 km), "Only <city>" filter chips; without `from` the browser orders by the visitor's location (never sent to us). `?intent=` filters by topic; chains never show | ✅ Live (DB tests, e2e) |
| What's next? | Replaces "Nearby" on the place page: non-chain places within 6 km grouped Coffee nearby / Catch a gig / Play / Shop / Eat after, max 4 each, empty groups skipped, other cities included and named, "~600 m · ~8 min walk" / "~2.6 km · ~8 min drive" (`WhatsNext`, `travelEstimate`) | ✅ Live (tests) |
| Landing pages | `/pasig/coffee`, `/pasig/buting`, `/pasig/buting/coffee` (see [seo](../seo/README.md)): text-first zine articles since 2026-12-26 (numbered places with a "why we like it" line, no photos); the city page links its topics and neighbourhoods in a "More in Pasig" section at the bottom (`MoreIn`, shared with topic pages; topics with 0 places hidden, counts kept). The top of the city page keeps only the category and tag filters | ✅ Live |
| Home order | Headline, "What are you after?" intents, "Around where?" search (placeholder "City or neighbourhood"; the dropdown still drops from `.where-box`), then city quick links and Near me. An intent is one tap to results near you, or near the typed area when one matches | ✅ Live (e2e) |
| Area chip | `/near` opens with "Near you · change" or "Around Pasig · change". *change* links to `/?intent=coffee`: the intent stays picked, the search box takes focus, and picking an area (or a city quick link, or Near me) goes to that intent's results (`WhereTo`, `AreaChip`) | ✅ Live (e2e) |
| Display | Cards and place pages show "Buting, Pasig" (neighbourhood, else legacy area) | ✅ Live |

### Look: paper, ink, stickers

Flashy where you tap, calm where you read. Tokens live in `web/design/tokens.json` (`paper`, `paper-alt`, `sticker-border`, `sticker-shadow`, `sticker-offset`, `rule-width`); rules in `web/src/styles/zine.css`.

- **Paper.** Public pages sit on `--paper` (#f6f4ee in light, the dark `surface` in dark). Cards, inputs and sheets stay white (`surface-raised`). Staff screens keep `surface` / `surface-alt`: `.admin-root` paints its own ground.
- **Stickers** (2px ink outline + hard 3px offset shadow, no blur; light ink outline and a violet shadow in dark) go **only** on: the photo box of place cards (not the caption), the place-page cover photo, the home intent buttons, the home search box, and the main CTAs (Navigate / Save). Use `.sticker` or add the element to the group in `zine.css`. Pressing a sticker moves it 3px into its shadow; reduced motion drops the move.
- **Badges on photos** ("Author verified", "Hidden gem") get a 1.5px outline and a -2deg tilt. The + save button gets the outline but never the tilt. Photos themselves stay clean.
- **Section heads** ("What's next?", "More in Pasig", "What are you after?", tag group labels) are small bold uppercase labels with a 3px ink rule to the right edge, still real headings (`.zine-head`, `.section-label`).
- **Never** on: long lists, forms (suggest, removal), legal pages, plan pages, or anything in `/admin`. No gradients, no new fonts.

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
