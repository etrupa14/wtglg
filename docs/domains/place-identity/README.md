# Place identity

> How the app knows two records are the same real place, and how a place gets a stable URL. Places arrive from staff, visitors and social posts, often with different spellings ("Bahay Kape" vs "The Bahay Café"), slightly different pins, or the same Facebook page. Identity gives every place a URL slug, a normalised name and address, and a set of strong identifiers (Google place ID, Facebook page, Instagram/Threads handle, website domain, phone), then scores candidates so a **human** decides: new place, merge, or reject. Matching suggests; it never merges on its own.

## Status

| Milestone / ticket | Description | Status |
|---|---|---|
| M2 | Normalisers: name, address, slug, unique slug (`web/src/lib/identity/normalize.ts`) | ✅ Live (unit tested) |
| M2 | Identifier parsers: Facebook, Instagram, Threads, website, phone (E.164), Google place ID; free-text extraction (`identifiers.ts`) | ✅ Live (unit tested) |
| M2 | Match scoring (`match.ts`) and DB candidate search `findMatches` (`web/src/lib/places/matches.ts`) | ✅ Live (unit + DB tested) |
| M2 | Hard block on exact identifier collision; slug redirects on rename/merge (`web/src/lib/places/service.ts`) | ✅ Live (DB tested) |
| M2 | Live duplicate check in the admin place form | ❌ Not implemented (no Places admin UI) |
| _(gap)_ | Route that serves `slug_redirects` (301 old slug → current URL) | ❌ Not implemented |
| M6 / M7 | Store `match_candidates` on submissions; `extractIdentifiers` on pasted social posts | 📋 Planned |

## Apps involved

| App | Role in this feature |
|---|---|
| `web/` | Pure identity library (`lib/identity`, safe for client, server and seed script) and DB-backed matching (`lib/places`) |
| Postgres | `pg_trgm` (`%` operator, `similarity()`, GIN index), PostGIS `ST_DWithin`, unique indexes |

## Docs

- [Architecture](./architecture.md) — modules, tables, indexes
- [Data flow](./data-flow.md) — duplicate check, identifier collision, slug choice, redirects
- [Roles](./roles.md) — who triggers identity checks and who decides
- [Business rules](./business-rules.md) — normalisation, thresholds, slugs, edge cases
- [Troubleshooting](./troubleshooting.md) — false matches, missed duplicates, slug surprises

## Related domains

- [places](../places/README.md) — every create/update/merge runs identity
- [cities](../cities/README.md) — the destination slug scopes place slugs and is stripped from them
- [discovery](../discovery/README.md) — public URLs `/<destination>/<place-slug>`
- moderation, community-submissions, source-ingestion — future consumers of `findMatches` and `extractIdentifiers`
