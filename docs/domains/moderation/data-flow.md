# Moderation — data flow

Today the services below are called only from tests; the review UI that calls them is planned for M6. Callers must check `can()` first — the services themselves don't (see business rules BR-10).

## 1. Approve a place

```mermaid
sequenceDiagram
  actor S as Staff
  participant Q as Queue (planned)
  participant AP as approvePlace
  participant DB as Postgres
  participant C as revalidatePublicData

  S->>Q: Approve
  Q->>Q: requireCan("place.approve", { destinationId })
  Q->>AP: id, { type: "staff", id }
  AP->>DB: SELECT place FOR UPDATE
  alt already approved
    AP-->>Q: unchanged (idempotent, no audit)
  else merged
    AP-->>Q: InvalidPlaceStateError
  else pending / rejected / hidden
    AP->>DB: status = approved, published_at = coalesce(published_at, now)
    AP->>DB: audit place.approve {status} → {approved}
    AP->>C: destination slug tag + places tag
  end
```

`published_at` is set only the first time, so a later rename knows the old slug was public and writes a redirect.

## 2. Reject a place

```mermaid
sequenceDiagram
  participant Q as Queue (planned)
  participant RP as rejectPlace
  participant DB as Postgres
  Q->>RP: id, actor, reason?
  RP->>DB: SELECT FOR UPDATE
  alt already rejected
    RP-->>Q: unchanged
  else not pending
    RP-->>Q: InvalidPlaceStateError ("Only pending places can be rejected")
  else pending
    RP->>DB: status = rejected
    RP->>DB: audit place.reject, after { status, reason }
  end
```

No cache revalidation: a pending place was never public.

## 3. Merge a duplicate into an existing place

```mermaid
sequenceDiagram
  participant Q as Queue (planned)
  participant M as mergePlaces(source, target)
  participant DB as Postgres
  participant C as revalidatePublicData

  Q->>M: sourceId, targetId, actor
  M->>DB: lock both places in id order (no deadlock)
  M->>M: refuse self-merge, merged source, merged/rejected target
  M->>DB: photos → target (sort after target's; drop is_cover if target has a cover)
  M->>DB: place_identifiers → target
  M->>DB: plan_items → target (drop source item where plan already has target)
  M->>DB: slug_redirects → target; add redirect source.slug → target
  M->>DB: places merged into source → merged_into_id = target
  M->>DB: source.status = merged, merged_into_id = target
  M->>DB: audit place.merge (moved counts)
  M->>C: source + target destination slugs
```

Effects visible to users: the duplicate's URL now opens the surviving place, its photos appear there (if approved), and any visitor plans that contained it now contain the survivor (once).

## 4. Photo approval and cover

```mermaid
sequenceDiagram
  participant Q as Queue / place editor (planned)
  participant SP as setPhotoStatus
  participant SC as setCoverPhoto
  participant DB as Postgres

  Q->>SP: photoId, approved|rejected|pending, { staffId }
  SP->>DB: lock photo; no-op if same status
  SP->>DB: update status (leaving approved also clears is_cover)
  SP->>DB: audit photo.status
  Q->>SC: placeId, photoId, { staffId }
  SC->>DB: lock place row (serialise cover changes)
  SC->>SC: photo must belong to place and be approved
  SC->>DB: clear other cover, set this one
  SC->>DB: audit photo.set_cover
```

## 5. Planned: unified review queue (M6)

Design from `docs/plans/mvp-build-plan.md` §2 "One pipeline for every source" — **planned, not built**:

1. Every source (staff entry, community submission, import) creates a `submissions` row: `kind`, `origin`, `payload` (proposed data), optional `place_id` (for edits/photos/reports), `guest_id` / `staff_id` / `source_import_id`, and `match_candidates` computed with `findMatches` at intake.
2. `/admin/queue` lists `status = pending` oldest first (index `submissions_status_created_idx`), filtered to destinations the moderator may act on (`can(..., { destinationId })`).
3. The detail view shows the proposed data, its source, and the likely duplicates with their reasons ("Same instagram handle", "42 m away", "Name similarity 87%").
4. The moderator decides:
   - **Approve as new place** → `createPlace` + `approvePlace` (or `createPlace` with `approve: true`); submission `approved`.
   - **Merge into existing** → apply/attach to the chosen place (or `mergePlaces` when both are already places); submission `merged`.
   - **Reject** → submission `rejected` with optional `decision_note`; the pending place/photo (if any) is rejected.
5. Every decision sets `reviewed_by_id` / `reviewed_at` and writes audit entries.

Staff "create and approve" still goes through the same code path so identity checks and audit always run.
