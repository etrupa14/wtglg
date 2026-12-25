# Place identity — architecture

```mermaid
flowchart LR
  subgraph pure["web/src/lib/identity (pure, no I/O)"]
    N["normalize.ts\nnormalizeName, normalizeAddress,\nslugify, uniqueSlug, FILLER_WORDS"]
    I["identifiers.ts\nnormalizeFacebookUrl / Instagram / Threads /\nWebsiteDomain / Phone / GooglePlaceId,\nidentifiersFromFields, extractIdentifiers"]
    S["match.ts\ntrigramSimilarity, distanceScore,\nscoreMatch, thresholds"]
  end
  Maps["lib/maps.ts\ndistanceKm (haversine)"]
  FM["lib/places/matches.ts\nfindMatches"]
  Admin["admin places actions\ncheckDuplicates"]
  Sub["lib/submissions/service.ts\nsubmitNewPlace"]
  Svc["lib/places/service.ts\nassertIdentifiersFree, slugFor"]
  Seed["scripts/seed.ts"]
  DB[("places.name_normalized (GIN trgm)\nplaces.location (GiST)\nplace_identifiers UNIQUE(kind,value)\nslug_redirects PK(destination, old_slug)")]

  S --> Maps
  Admin --> FM
  Sub --> FM
  Sub --> I
  FM --> N & I & S
  Svc --> N & I
  Seed --> N
  FM --> DB
  Svc --> DB
```

## Components

| Component | Path | Responsibility |
|---|---|---|
| Barrel | `web/src/lib/identity/index.ts` | Re-exports the three modules |
| Normalisers | `web/src/lib/identity/normalize.ts` | `fold` (NFD, strip marks, lowercase, `&`→`and`, drop apostrophes, punctuation→space); `normalizeName` (drops `FILLER_WORDS`); `normalizeAddress` (expands st/rd/ave/blvd/brgy/bgy/hwy/bldg/flr, drops `philippines`/`ph` and 4-digit postcodes); `slugify`; `uniqueSlug` |
| Identifier parsers | `web/src/lib/identity/identifiers.ts` | Canonical `{ kind, valueNormalized }` per platform; `identifiersFromFields` (form fields), `extractIdentifiers` (free text: captions, bios); `dedupeIdentifiers` |
| Scoring | `web/src/lib/identity/match.ts` | `scoreMatch(candidate, existing)` → `{ score 0..1, reasons[] }`; JS port of pg_trgm similarity; tunable constants |
| Distance | `web/src/lib/maps.ts` → `distanceKm` | Haversine, shared with discovery |
| Candidate search | `web/src/lib/places/matches.ts` → `findMatches` | Three SQL sources unioned, ordered (identifier hits first, then name similarity, then distance) and capped at 50, then scored in JS |
| Admin duplicate check | `web/src/app/admin/(console)/places/actions.ts` → `checkDuplicates` | Server action behind the create form's live check: `findMatches` (top 6) plus destination name, `sameIdentifier` flag (a reason starting "Same ") and `canOpen` (scope) |
| Submission matching | `web/src/lib/submissions/service.ts` → `submitNewPlace` | `extractIdentifiers` on the visitor's links, `findMatches` within the chosen destination, result stored as `match_candidates` |
| Write-time checks | `web/src/lib/places/service.ts` → `assertIdentifiersFree`, `slugFor`, redirect writes in `updatePlace` / `mergePlaces` | |
| Errors | `web/src/lib/places/errors.ts` → `DuplicateIdentifierError` | Names the place that owns the identifier (the merge survivor if any) |

## Tables (`web/src/db/schema.ts`)

| Table | Key columns | Constraint / index |
|---|---|---|
| `places` | `slug`, `name_normalized`, `address_normalized`, `location` | `UNIQUE(destination_id, slug)`; GIN `gin_trgm_ops` on `name_normalized`; GiST on `location` |
| `place_identifiers` | `place_id`, `kind` (`google_place_id`, `facebook_url`, `instagram_handle`, `threads_handle`, `website_domain`, `phone`), `value_normalized` | `UNIQUE(kind, value_normalized)` — one owner per identifier, globally; index on `place_id`; cascade on place delete |
| `slug_redirects` | `destination_id`, `old_slug`, `place_id` | `PK(destination_id, old_slug)`; cascade on place delete |
| `submissions.match_candidates` | `jsonb MatchCandidate[]` (`placeId`, `score`, `reasons`) | Written when a visitor suggests a place; read by the queue detail page |

Extensions `postgis`, `pg_trgm`, `unaccent` come from migration 0000. `unaccent` is installed but normalisation happens in JS, so the DB and the app agree byte for byte.

## External dependencies

`libphonenumber-js` for phone parsing. No external APIs (Google place IDs are entered, not looked up).
