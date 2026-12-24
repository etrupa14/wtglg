# Places — data flow

All flows live in `web/src/lib/places/service.ts`. Each mutation is a single transaction; cache revalidation (`revalidatePublicData`) runs **after** commit and only when the change is publicly visible.

## Create (staff "create and approve", or pending)

```mermaid
sequenceDiagram
  participant C as Caller (admin UI / queue, future)
  participant M as findMatches
  participant S as createPlace
  participant DB as Postgres
  participant Cache as revalidatePublicData

  C->>M: name, lat/lng, address, identifiers
  M->>DB: identifier hit OR within 500 m OR similar name in destination
  M-->>C: ranked PlaceMatch[] (score, reasons)
  Note over C: Human decides: new place, merge, or cancel
  C->>S: CreatePlaceInput + actor {type, id, approve?}
  S->>S: zod validate; guest + approve -> PlaceValidationError
  S->>S: collect identifiers (extra + identifierFields + phone/website)
  S->>DB: BEGIN; load destination (missing -> PlaceValidationError)
  S->>DB: assertIdentifiersFree (hit -> DuplicateIdentifierError naming owner/survivor)
  S->>DB: slugFor: slugify(name, destSlug) then -2, -3 ... skipping places and foreign redirects
  S->>DB: INSERT places (status approved+publishedAt if approve, else pending)
  S->>DB: INSERT place_identifiers; writeAudit place.create; COMMIT
  alt approved on create
    S->>Cache: expire "places" + "destination:<slug>"
  end
  S-->>C: PlaceRow
```

`createPlace` does **not** call `findMatches` itself; fuzzy duplicates are the caller's job (shown to a human). It only hard-blocks exact identifier collisions.

## Update and rename

```mermaid
sequenceDiagram
  participant C as Caller
  participant S as updatePlace
  participant DB as Postgres
  C->>S: id, patch (any subset of fields), actor
  S->>DB: BEGIN; SELECT ... FOR UPDATE (missing -> PlaceNotFoundError)
  alt status = merged
    S-->>C: InvalidPlaceStateError (edit the survivor)
  end
  S->>S: lat without lng (or reverse) -> PlaceValidationError
  opt name changed
    S->>DB: new slug via slugFor (own redirects allowed)
    opt slug differs AND publishedAt set
      S->>DB: UPSERT slug_redirects(old slug -> this place)
    end
    S->>DB: DELETE redirect equal to new slug for this place (rename back)
  end
  S->>DB: diff derived identifiers (phone, website): assert added are free, delete removed, insert added
  S->>DB: UPDATE places; writeAudit place.update (changed keys only); COMMIT
  opt place was approved
    S->>S: revalidatePublicData([destination])
  end
```

Empty patch (or a name equal to the current one with nothing else) returns the row unchanged, without audit or revalidation.

## Approve / reject

- `approvePlace`: locks the row; `approved` → no-op (idempotent, no revalidation); `merged` → `InvalidPlaceStateError`; otherwise sets `approved` and `published_at` (kept if already set, e.g. re-approving a hidden or rejected place). Audits and revalidates.
- `rejectPlace(id, actor, reason?)`: only `pending` → `rejected`; already `rejected` is a no-op; anything else throws. Reason goes in the audit `after`. No revalidation (it was never public).

## Merge (duplicate into survivor)

```mermaid
sequenceDiagram
  participant C as Caller
  participant S as mergePlaces(source, target)
  participant DB as Postgres
  C->>S: sourceId, targetId, actor
  S->>DB: BEGIN; lock both rows in sorted id order (no deadlock between opposite merges)
  S->>S: refuse self-merge, source already merged, target merged/rejected
  S->>DB: photos -> target (sort after target's; drop source cover if target has one)
  S->>DB: place_identifiers -> target (globally unique, cannot collide)
  S->>DB: plan_items -> target (drop where the plan already has target)
  S->>DB: slug_redirects pointing at source -> target; add redirect source.slug -> target
  S->>DB: places merged into source -> mergedIntoId = target (chain flattening)
  S->>DB: source.status = merged, mergedIntoId = target; writeAudit place.merge (moved counts); COMMIT
  S->>S: revalidatePublicData([source dest, target dest])
```

## Seed (dev/preview)

`web/scripts/seed.ts` upserts sample places by `(destination_id, slug)` straight into `places`, bypassing the service: no identifiers, no audit, no revalidation. Re-runs update content fields but leave `status` and `published_at` alone, so a place a moderator hid stays hidden.
