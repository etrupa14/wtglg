# Moderation — data flow

All services below take the staff actor and check `can()` themselves (see business rules BR-11); the admin actions also call `requireCan(...)` first.

## 1. Place status change (approve / reject / hide / unhide / re-open)

```mermaid
sequenceDiagram
  actor S as Staff
  participant UI as /admin/places/[id] (StatusActions)
  participant A as placeStatusAction
  participant SV as place service
  participant DB as Postgres
  participant C as revalidatePublicData

  S->>UI: pick action, confirm (note required for reject, optional for hide)
  UI->>A: id, intent, note
  A->>A: reject without note → "Add a short note…"
  A->>A: requireCan("place.approve", { destinationId })
  A->>SV: approvePlace / rejectPlace(note) / hidePlace(note) / unhidePlace / reopenPlace
  SV->>DB: SELECT place FOR UPDATE; authorize(place.approve)
  alt already in target state
    SV-->>A: unchanged (idempotent, no audit)
  else not allowed from this state
    SV-->>A: InvalidPlaceStateError (shown on the form)
  else
    SV->>DB: update status (approve/unhide: published_at = coalesce(published_at, now))
    SV->>DB: audit place.<action> (reason for reject/hide)
    SV->>C: approve / hide / unhide: destination slug tag + places tag
  end
  A-->>S: redirect /admin/places/[id]?saved=<intent>; History shows the new entry
```

`published_at` is set only the first time, so a later rename knows the old slug was public and writes a redirect. Reject and re-open don't revalidate: a pending/rejected place was never public.

## 2. Merge a duplicate into an existing place

```mermaid
sequenceDiagram
  participant UI as MergePanel (/admin/places/[id])
  participant A as mergePlaceAction
  participant M as mergePlaces(source, target)
  participant DB as Postgres
  participant C as revalidatePublicData

  UI->>UI: searchMergeTargets(name) — not merged/rejected, in scope; confirm
  UI->>A: id, targetId
  A->>A: requireCan(place.approve) for both destinations
  A->>M: sourceId, targetId, staff
  M->>DB: lock both places in id order (no deadlock); authorize both
  M->>M: refuse self-merge, merged source, merged/rejected target, published source into non-approved target
  M->>DB: photos → target (sort after target's; drop is_cover if target has a cover)
  M->>DB: place_identifiers → target
  M->>DB: plan_items → target (drop source item where plan already has target)
  M->>DB: slug_redirects → target; add redirect source.slug → target
  M->>DB: places merged into source → merged_into_id = target
  M->>DB: source.status = merged, merged_into_id = target
  M->>DB: audit place.merge (moved counts)
  M->>C: source + target destination slugs
  A-->>UI: redirect to the target's page
```

Effects visible to users: the duplicate's URL now opens the surviving place, its photos appear there (if approved), and any server-side plans that contained it now contain the survivor (once).

## 3. Photo review and cover

```mermaid
sequenceDiagram
  participant Q as /admin/photos or /admin/places/[id]/photos
  participant SP as setPhotoStatus
  participant SC as setCoverPhoto
  participant DB as Postgres

  Q->>Q: listPendingPhotos(staff) — scoped, oldest 100, presigned previews
  Q->>SP: photoId, approved|rejected|pending, staff actor
  SP->>DB: lock photo
  SP->>SP: can(staff, photo.approve, place's destination) else forbidden, no-op if same status
  SP->>SP: approve: needs processed variants (else not_processed), copy them to public/
  SP->>DB: update status + variants (leaving approved also clears is_cover)
  SP->>DB: audit photo.status, COMMIT
  SP->>SP: delete public copies (pending) or public + processed copies (rejected), revalidatePublicData
  Q->>SC: placeId, photoId, staff actor
  SC->>DB: lock place row (serialise cover changes)
  SC->>SC: can(staff, photo.approve, destination) else forbidden
  SC->>SC: photo must belong to place and be approved
  SC->>DB: clear other cover, set this one
  SC->>DB: audit photo.set_cover, then revalidatePublicData
```

"Re-process" (`reprocessPhoto`) audits `photo.reprocess` and queues `processPhoto` again (not for rejected photos). `processPhoto` writes its variants, then re-reads the row `FOR UPDATE`: an approved photo is published under the lock, a pending one keeps private keys, a photo rejected meanwhile gets nothing written and its fresh copies removed. Details: [photos data flow](../photos/data-flow.md).

## 4. Staff-created places

A place created in `/admin/places/new` is `pending` (or approved straight away with "create and approve", which needs `place.approve`). Pending staff places are reviewed from `/admin/places?status=pending` (linked from the queue with a count) using the status actions in §1 — they are not `submissions`.

## 5. Community submission queue

```mermaid
sequenceDiagram
  actor M as Staff
  participant L as /admin/queue
  participant D as /admin/queue/[id]
  participant R as lib/submissions/review.ts
  participant P as place service
  participant DB as Postgres

  M->>L: tab New places | Edits | Reports (pending counts), destination filter, "Show decided"
  L->>R: queueCounts(staff), listQueue(staff, { kind, status, destinationId, limit 50 })
  R->>DB: pending oldest first (decided newest first), filtered by scope
  M->>D: open item
  D->>R: getSubmission(id, staff) — can(submission.review, destination) else 404
  R-->>D: item, duplicate candidates (current state), place as it is now, categories
  M->>D: decide
  D->>R: approveSubmission(id, staff, overrides) / rejectSubmission(id, staff, note) / mergeSubmission(id, staff, targetId)
  R->>DB: BEGIN; lock submission FOR UPDATE; check scope; must be pending
  alt new_place approve
    R->>P: createPlace(payload + overrides, isCommunityPick, identifiers from links, approve)
  else new_place merge
    R->>P: updatePlace(target, fill empty description/area/address)
    R->>DB: insert link identifiers on target (on conflict do nothing)
  else edit approve
    R->>P: updatePlace(place, ticked/adjusted fields)
  else report handled
    R->>P: hidePlace(place, "Report: <reason>") if ticked
  else reject / dismiss
    R->>R: note required
  end
  R->>DB: submission status, reviewed_by_id, reviewed_at, decision_note, place_id; audit submission.*; COMMIT
  D-->>M: back to the tab with "Approved and published." / "Rejected." / "Merged into the existing place."
```

The place service runs its own transactions, so the submission stays locked (a second reviewer waits, then sees it decided) until the place change is done and the decision recorded. If recording the decision fails after the place change committed, the change stands and the submission stays pending (known gap).

Errors are shown in staff words: a suggested link owned by another place ("Merge it into that place instead"), invalid state, validation; anything else is logged by error code and shown as "Nothing was changed; try again."
