# Place identity — data flow

## 1. Duplicate check before create (`findMatches`)

```mermaid
sequenceDiagram
  participant C as Caller (admin create form / suggest a place)
  participant F as findMatches
  participant DB as Postgres
  participant SM as scoreMatch (JS)
  C->>F: name, lat, lng, address?, destinationId?, identifiers / identifierFields, excludePlaceId?
  F->>F: normalizeName, normalizeAddress, identifiersFromFields
  F->>DB: SELECT places WHERE status NOT IN (merged, rejected) AND (\n  id IN identifier hits\n  OR ST_DWithin(location, point, 500 m)\n  OR (same destination AND name % q AND similarity >= 0.5))\n  ORDER BY identifier hit, similarity desc, distance LIMIT 50
  F->>DB: SELECT place_identifiers for those places
  loop each candidate
    F->>SM: fingerprint(candidate) vs fingerprint(existing)
    SM-->>F: score, reasons
  end
  F-->>C: score >= 0.35, sorted desc, top 10 (default)
```

- The name-only source runs only when `destinationId` is given, so a wrong pin is still caught by name inside the destination.
- `pending`, `approved` and `hidden` places are all candidates (a pending duplicate matters as much as a live one).
- `excludePlaceId` leaves out the place being edited.

### Scoring (`web/src/lib/identity/match.ts`)

1. Any shared `(kind, value)` identifier → **score 1**, decisive, with reasons like `Same facebook url: facebook.com/bahaykape`.
2. Otherwise a weighted blend: name 0.5, distance 0.35, address 0.15. When either address is missing its weight is dropped and the rest renormalised.
   - Distance score: 1 up to 150 m, linear to 0.3 at 500 m, 0 beyond.
   - Name/address similarity: trigram similarity, same recipe as `pg_trgm`.
3. Same name (≥ 0.6) within 150 m → floored at **0.85**.
4. More than 500 m apart and different name (< 0.6) → capped at **0.3** (so never reported).
5. Reported if ≥ 0.35. `LIKELY_DUPLICATE` (0.75) is exported but no screen uses it yet: the admin form shows every candidate with its percentage and highlights identifier collisions ("saving will be refused").

## 2. Exact identifier collision on write

```mermaid
sequenceDiagram
  participant S as createPlace / updatePlace
  participant DB as Postgres
  S->>S: identifiers = extra + identifierFields + derived(phone, website), deduped
  S->>DB: join place_identifiers->places WHERE (kind,value) IN (...) [AND place != self]
  alt hit
    S->>DB: if owner.merged_into_id, load survivor
    S-->>S: throw DuplicateIdentifierError(identifier, owner or survivor)
  else free
    S->>DB: INSERT place_identifiers
  end
```

On update only **added** derived identifiers are checked; removed ones are deleted. Identifiers passed via `identifierFields` / `identifiers` are only accepted on create today; `updatePlace` has no way to add a Facebook/Instagram/Threads/Google identifier.

## 3. Choosing a slug (`slugFor`)

```mermaid
sequenceDiagram
  participant S as service
  participant DB as Postgres
  S->>S: base = slugify(name, destinationSlug)
  loop base, base-2, base-3 ... base-1000
    S->>DB: place in same destination with this slug (not self)?
    S->>DB: redirect in same destination with this slug pointing at another place?
    alt neither
      S-->>S: use it
    end
  end
```

`slugify`: fold the name, spaces → hyphens, strip a trailing `-<destinationSlug>` ("Bahay Kape Siargao" in `siargao` → `bahay-kape`), cap at 80 chars, fall back to `place`.

## 4. Redirects

| Trigger | Write |
|---|---|
| Rename of a place with `published_at` | Upsert `(destination, old_slug) → place` |
| Rename back to a slug that is this place's redirect | Delete that redirect row |
| Merge source → target | Repoint all redirects of source to target; upsert `(source destination, source.slug) → target` |

**Reading redirects.** `/[city]/[place]` calls `getPlace(city, slug)`; on a miss it calls `getPlaceRedirect(city, slug)` (`web/src/lib/data/index.ts`), which looks up `slug_redirects` by `(destination, old_slug)` and returns the target's current destination slug and slug, only if the target is approved and its destination active. The page then answers with `permanentRedirect` (HTTP 308) to `/<destination>/<slug>`, which also covers merges into another destination. The lookup is cached (`cacheLife("minutes")`) with the old and the target destination's tags.
