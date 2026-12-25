# Cities (destinations) — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | A destination is public if `is_active = true`, even with no approved places yet (it shows an empty state). Inactive: missing from the picker and `/<slug>` 404s. Changed from the original plan so a fresh install without sample data can still be browsed. | `listDestinations`, `getDestination` in `web/src/lib/data/index.ts` | Plan §2: "a destination shows only once it has approved places". Tested in `web/src/lib/data/index.test.ts`. |
| BR-2 | New destinations default to inactive. | schema default `is_active = false` | Admin opts in. |
| BR-3 | Slug: 1–60 chars, lowercase letters/digits and single hyphens (`el-nido`, `metro-manila-2`), unique across all destinations. | `slugSchema`, unique column, `isUniqueViolation` mapping | It is the first URL segment. |
| BR-4 | Name and province required (≤120); kind ∈ city/municipality/island/area; island group ∈ Luzon/Visayas/Mindanao; lat −90..90, lng −180..180; tagline ≤160; sort order whole number −100000..100000. Checkbox absent = inactive. | `destinationSchema` | Tests: `schemas.test.ts`. |
| BR-5 | Only admins create/edit destinations and categories; every change is audited with before/after. | `requireCan("destination.manage")`, `writeAudit` | Plan §1 roles. |
| BR-6 | Destinations cannot be deleted from the UI (no delete action); hide them with `is_active = false`. Places reference destinations without cascade. | absence of delete; FK | Keeps place history intact. |
| BR-7 | Picker order: `sort_order`, then name. Home "popular" quick picks: top 4 by approved place count. | `listDestinations`, `web/src/app/page.tsx` | |
| BR-8 | `placeCount` counts approved places only. | `placeCount` subquery in `web/src/lib/data/index.ts` | |
| BR-9 | Place slugs are scoped by destination; the same place slug can exist in two destinations. | `UNIQUE(destination_id, slug)` | See [place-identity](../place-identity/business-rules.md). |
| BR-10 | Country defaults to `PH`; nothing in the UI sets another country yet. | schema | Philippines first, other countries without a schema change. |
| BR-11 | Slugs that would shadow a top-level route or common static file are refused ("That slug is reserved for a page of the site. Choose another."): `admin`, `api`, `near`, `plans`, `not-found`, `manifest`, `favicon`, `robots`, `sitemap`, `_next`, `static`, `public`. Keep the list in step with `src/app` when adding a top-level route. | `RESERVED_DESTINATION_SLUGS` in `web/src/app/admin/_lib/schemas.ts` (`destinationSchema`) | The slug is the first URL segment. |
| BR-12 | Creating or editing a destination expires its public cache tag (both the old and new slug on a rename); category changes expire every destination and `categories`. | `revalidatePublicData` in `destinations/actions.ts`, `categories/actions.ts` | Activation, hiding and renames show at once. |

## Edge cases

- **Changing a destination slug breaks every public URL under it** (`/<old>/...`): there is no destination-level redirect, and `slug_redirects` is keyed by destination id + place slug, so it does not help. Plans saved in browsers keep the old `destinationSlug` and link to 404s. The form warns: "It's part of public links, so changing it breaks old ones."
- **Reserved slugs** are enforced by the form schema only (BR-11); a destination written by SQL or the seed is not checked. A new top-level route must be added to the list.
- **Deactivating a destination** hides it and all its places at once (the action expires its public tag).
- **Renaming a category** in admin updates place labels that come from the database (`placeCategoryName` on cards, the place line and "Nearby") and the filter chips; the shared-plan page still uses the static list in `web/src/lib/categories.ts` (`categoryName`). A category with a slug outside the 10 launch slugs gets the map-pin fallback icon (`CategoryIcon`).
- **Re-running the seed** only inserts missing destinations; it never changes existing rows.
- The reference seed is the 25 densest Luzon and Visayas cities (2026-12-26). Other places (Davao City, Iloilo City, Cebu City, Baguio, islands, resort towns) are not seeded; admin adds them. Mindanao is deliberately out for now.
- Destinations removed from the reference list are never deleted by the seed; hide them in admin if a database still has them.
- `center` is stored and returned but no visitor screen uses it yet (no map view).

## Open questions

- Should destination slugs be immutable once active, or get their own redirect table?
- Region grouping in the picker (by `island_group`) and other countries: when?
