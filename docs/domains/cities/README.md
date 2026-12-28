# Cities (destinations)

> The places a traveller says they are going to: "Manila", "Makati", "Mandaue". They are **destinations**: the schema allows a city, municipality, island or area, but the seeded reference list is cities only — the 25 densest in Luzon and Visayas (decision 2026-12-26, see [reference list](./reference-data.md)). Each one groups places, gives the first segment of every public URL (`/siargao/...`), and appears in the "Where to?" picker. The admin creates and activates them; a destination is public when it is **active** (it may have no approved places yet). Philippines first (`country = PH`), with the schema ready for other countries. Code and tables say `destinations`; the plan and older docs say "cities".

## Status

| Milestone / ticket | Description | Status |
|---|---|---|
| M1 | `destinations` table with kind, province, island group, country, center point, tagline, active flag, sort order | ✅ Live |
| M1 | Admin screen `/admin/destinations`: list, create, edit (admin only), audited | ✅ Live (schema unit tests; no e2e) |
| M1 | Categories admin `/admin/categories` (configured alongside destinations) | ✅ Live |
| M1 | PH reference seed: 12 destinations (7 active by default) via `npm run db:seed` (insert-only, production-safe) | Replaced 2026-12-26 |
| _(owner decision 2026-12-26)_ | Reference seed = the 25 densest cities in Luzon and Visayas (PSA 2020 population / land area), all active, `sort_order` = density rank; Mindanao later | ✅ Live |
| _(owner decision 2026-12-28)_ | San Rafael (Bulacan), San Fernando and Clark (Pampanga) added by migration `0018_cities_outside_metro`, insert-only, after the 25 | ✅ Built |
| _(gap)_ | Changing a destination slug keeps old URLs working | ❌ Not implemented (old links break) |
| _(no ticket)_ | Destination/category admin edits refresh public pages immediately (`revalidatePublicData`) | ✅ Live |
| _(no ticket)_ | Reserved destination slugs (names of top-level routes and common static files) | ✅ Live (schema tests) |
| _(later)_ | Per-destination moderators (`staff_scopes` rows + UI) | 📋 Planned (table and `can()` ready, empty) |
| _(later)_ | Other countries; region grouping in the picker | 📋 Planned |

## Apps involved

| App | Role in this feature |
|---|---|
| `web/` admin (`/admin/destinations`, `/admin/categories`) | Admin manages destinations and categories |
| `web/` public (`/`, `/[city]`, `/near`) | Reads active destinations with approved places (see [discovery](../discovery/README.md)) |
| Postgres + PostGIS | `destinations.center` point |

## Docs

- [Reference list](./reference-data.md) — the 25 seeded cities, sources, density method, conflicts
- [Architecture](./architecture.md) — table, admin screens, readers
- [Data flow](./data-flow.md) — admin create/edit, how a destination becomes visible
- [Roles](./roles.md) — admin only; moderator scopes
- [Business rules](./business-rules.md) — visibility, slugs, edge cases
- [Troubleshooting](./troubleshooting.md) — "my destination doesn't show"

## Related domains

- [places](../places/README.md) — every place belongs to one destination
- [place-identity](../place-identity/README.md) — place slugs are unique per destination and drop a trailing destination slug
- [discovery](../discovery/README.md) — picker, destination page, near me
- staff-access — `destination.manage` / `category.manage` are admin-only; `staff_scopes` limits moderators per destination
- trip-plans — a plan is named after its destination ("Siargao trip")
