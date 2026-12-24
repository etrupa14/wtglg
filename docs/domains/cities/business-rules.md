# Cities (destinations) — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | A destination is public only if `is_active = true` **and** it has at least one approved place. Otherwise it is missing from the picker and `/<slug>` 404s. | `listDestinations`, `getDestination` in `web/src/lib/data/index.ts` | Plan §2: "a destination shows only once it has approved places". Tested in `web/src/lib/data/index.test.ts`. |
| BR-2 | New destinations default to inactive. | schema default `is_active = false` | Admin opts in. |
| BR-3 | Slug: 1–60 chars, lowercase letters/digits and single hyphens (`el-nido`, `metro-manila-2`), unique across all destinations. | `slugSchema`, unique column, `isUniqueViolation` mapping | It is the first URL segment. |
| BR-4 | Name and province required (≤120); kind ∈ city/municipality/island/area; island group ∈ Luzon/Visayas/Mindanao; lat −90..90, lng −180..180; tagline ≤160; sort order whole number −100000..100000. Checkbox absent = inactive. | `destinationSchema` | Tests: `schemas.test.ts`. |
| BR-5 | Only admins create/edit destinations and categories; every change is audited with before/after. | `requireCan("destination.manage")`, `writeAudit` | Plan §1 roles. |
| BR-6 | Destinations cannot be deleted from the UI (no delete action); hide them with `is_active = false`. Places reference destinations without cascade. | absence of delete; FK | Keeps place history intact. |
| BR-7 | Picker order: `sort_order`, then name. Home "popular" quick picks: top 4 by approved place count. | `listDestinations`, `web/src/app/page.tsx` | |
| BR-8 | `placeCount` counts approved places only. | `placeCount` subquery in `web/src/lib/data/index.ts` | |
| BR-9 | Place slugs are scoped by destination; the same place slug can exist in two destinations. | `UNIQUE(destination_id, slug)` | See [place-identity](../place-identity/business-rules.md). |
| BR-10 | Country defaults to `PH`; nothing in the UI sets another country yet. | schema | Philippines first, other countries without a schema change. |

## Edge cases

- **Changing a destination slug breaks every public URL under it** (`/<old>/...`): there is no destination-level redirect, and `slug_redirects` is keyed by destination id + place slug, so it does not help. Plans saved in browsers keep the old `destinationSlug` and link to 404s. The form warns: "It's part of public links, so changing it breaks old ones."
- **Reserved paths**: the slug schema does not reserve names used by static routes. A destination slugged `admin`, `near` or `plans` is shadowed by those routes and unreachable publicly; `api` collides with the route handlers folder. Avoid them (not enforced).
- **Deactivating a destination** hides it and all its places, but cached public pages keep showing them until `cacheLife("minutes")` expires, because the admin action doesn't expire public cache tags.
- **Renaming a category** in admin doesn't change the visitor label: cards, the place line and "Nearby" use the static list in `web/src/lib/categories.ts` (`categoryName`), while the filter chips use the DB `plural` from `listCategories`, cached for hours and never expired by the admin action. A category with a slug outside the 10 launch slugs has no icon (`CategoryIcon`) and shows its slug as the name.
- **Re-running the seed** resets `is_active`, `sort_order` and other fields of the 12 sample destinations to the sample values, undoing admin edits to them.
- The plan's launch list also names Quezon City, Pasig, Davao City and Iloilo City; they are not in the sample seed. Admin adds them.
- `center` is stored and returned but no visitor screen uses it yet (no map view).

## Open questions

- Should destination slugs be immutable once active, or get their own redirect table?
- Should the admin actions call `revalidatePublicData([slug])` (and expire `categories`) so activation is immediate?
- Region grouping in the picker (by `island_group`) and other countries: when?
