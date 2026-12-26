# Neighbourhoods

> What locals call part of a city: "Buting" or "Kapitolyo" in Pasig. Not an address (the street address stays in `places.address`). A place points at one neighbourhood, and cards and place pages show "Buting, Pasig". Each neighbourhood with places gets a page (`/pasig/buting`, plus `/pasig/buting/coffee`). Staff manage them per city. The suggest form and imports match free text by name or alias.

## Status

| Item | Description | Status |
|---|---|---|
| 2026-12-26 | `neighbourhoods` table (destination, name, slug unique per city, `aliases text[]`) and `places.neighbourhood_id` (migration `0012_neighbourhoods_seo`) | ✅ Live (tests) |
| 2026-12-26 | Existing `places.area` text moved into neighbourhoods and cleared (migration `0013_neighbourhoods_from_area`, re-runnable) | ✅ Live (rolled-back migration test) |
| 2026-12-26 | Admin → Neighbourhoods: list, add, rename, aliases, merge (`/admin/neighbourhoods`) | ✅ Live |
| 2026-12-26 | Place editor picker with inline "Add a new neighbourhood" (`NeighbourhoodPicker`) | ✅ Live |
| 2026-12-26 | Picker suggests well-known names per seeded city (`suggestions.ts`), to staff who may add neighbourhoods; one is only created when a place using it is saved | ✅ Built (unit tests) |
| 2026-12-26 | Free text from suggestions, imports and the places backup is matched by name or alias (`resolvePlaceNeighbourhood`, `matchNeighbourhood`) | ✅ Live (tests) |

## Key decisions

- **`area` is kept as a legacy fallback.** Migration 0013 moves every value into a neighbourhood and clears it. Free text that matches no neighbourhood, from a suggestion or import, stays in `area` until staff pick or add one. Display prefers the neighbourhood (`placeArea` in `web/src/lib/where.ts`).
- **One URL space per city.** `/pasig/<x>` can be a topic, a place or a neighbourhood. `citySlugTaken` (`web/src/lib/slugs.ts`) keeps them apart. Topic slugs are reserved. Place slugs, slug redirects and neighbourhood slugs are unique together. The migration appends `-area` on a clash.
- **Renaming changes the slug.** The page moves, with no redirect from the old neighbourhood URL (owner decision pending).
- **Permission:** `neighbourhood.manage`, held by admins and moderators and scoped by city.
- **Matching is exact after folding.** Case, accents, punctuation and "Barangay/Brgy." are ignored. There is no fuzzy guessing.
- **Merge:** places move to the kept neighbourhood, and the merged name and its aliases become aliases there.

## Files

- Schema: `web/src/db/schema.ts` (`neighbourhoods`, `places.neighbourhoodId`); migrations `web/drizzle/0012_*.sql`, `0013_*.sql`
- Logic: `web/src/lib/neighbourhoods/{match,service,suggestions,index}.ts`, `web/src/lib/slugs.ts`
- Place service hook: `web/src/lib/places/service.ts` (create/update resolve the neighbourhood)
- Admin: `web/src/app/admin/(console)/neighbourhoods/**`, `web/src/app/admin/(console)/places/NeighbourhoodPicker.tsx`
- Public: `web/src/app/[city]/[place]/page.tsx` (dispatcher), `web/src/lib/seo/landing.ts`
- Backup: `web/scripts/places-backup.ts` saves the neighbourhood name and aliases, and matches or creates it on load
- Tests: `web/src/lib/neighbourhoods/neighbourhoods.test.ts`

## Edge cases

- Every change is audited (`neighbourhood.create|update|merge`), revalidates public data and queues the SEO job.
- An explicit pick must be in the place's city. Otherwise the save fails with `NeighbourhoodError` (`wrong_city`).
- Suggestion merges only fill `area` when the target place has no neighbourhood.

## Related

[seo](../seo/README.md) · [places](../places/README.md) · [discovery](../discovery/README.md)
