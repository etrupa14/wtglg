# Places — data flow

All flows live in `web/src/lib/places/service.ts`. Each mutation is a single transaction that first locks the row, then checks `can()` for the place's destination (`PlacePermissionError` if denied); cache revalidation (`revalidatePublicData`) runs **after** commit and only when the change is publicly visible.

## Admin screens (`/admin/places`)

```mermaid
sequenceDiagram
  actor St as Staff
  participant P as Places pages
  participant A as actions.ts (server actions)
  participant S as place service
  St->>P: /admin/places (requireCanAnywhere place.edit)
  P-->>St: places in editable destinations, filters q / destination / category / status, 25 per page
  St->>P: /admin/places/new
  loop while typing (debounced, create only)
    P->>A: checkDuplicates(name, lat/lng, destination, address, phone, website, socials)
    A-->>P: candidates (score, reasons, sameIdentifier, canOpen)
  end
  St->>A: createPlaceAction (intent pending | approve)
  A->>A: requireCan place.edit (+ place.approve for approve) on the chosen destination
  A->>S: createPlace(..., { type: staff, staff, approve })
  A-->>St: redirect /admin/places/<id>?saved=created|approved
  St->>A: updatePlaceAction / placeStatusAction (after confirmation) / mergePlaceAction
  A->>A: requireCan on the place's destination (both for merge)
  A->>S: updatePlace / approve / reject(note) / hide(note?) / unhide / reopen / mergePlaces
  A-->>St: redirect with ?saved=<intent> (merge: to the survivor), or the error on the form
```

Domain errors come back as form messages: a taken identifier is shown on its field ("Already used by X."), `InvalidPlaceStateError` / `PlaceValidationError` as the message, `PlacePermissionError` as "You can't do that in this destination.", a missing place as "That place no longer exists.". Unknown errors propagate to the error boundary.

## Create (staff "Publish" or "Save as draft")

Staff create from the one-screen editor on `/admin/places/new` ([place-editor.md](./place-editor.md)): optional Facebook link (checked on blur), Basics, About, Tags, Contact & hours, Highlights, then "Publish" or "Save as draft". `createPlaceAction` expands a short Maps link, validates the form (`tags` = comma-separated slugs), checks the Facebook link is a Page link, then calls `createPlace` with `tagSlugs`. The steps below are what the save does.

```mermaid
sequenceDiagram
  participant C as Caller (admin form / submission review)
  participant M as findMatches
  participant S as createPlace
  participant DB as Postgres
  participant Cache as revalidatePublicData

  C->>M: name, lat/lng, address, identifiers
  M->>DB: identifier hit OR within 500 m OR similar name in destination
  M-->>C: ranked PlaceMatch[] (score, reasons)
  Note over C: Human decides: new place, merge, or cancel
  C->>S: CreatePlaceInput + actor {type: staff, staff, approve?} | {type: guest|system}
  S->>S: zod validate; non-staff + approve -> PlaceValidationError
  S->>S: staff: can(place.edit) [+ can(place.approve) if approve] on destination, else PlacePermissionError
  S->>S: collect identifiers (extra + identifierFields + phone/website)
  S->>DB: BEGIN; load destination (missing -> PlaceValidationError)
  S->>DB: assertIdentifiersFree (hit -> DuplicateIdentifierError naming owner/survivor)
  S->>DB: slugFor: slugify(name, destSlug) then -2, -3 ... skipping places and foreign redirects
  S->>DB: INSERT places (status approved+publishedAt if approve, else pending)
  S->>DB: resolvePlaceTags (unknown / inactive / not for this category / two in a pick-one group -> TagValidationError)
  S->>DB: INSERT place_identifiers, place_tags; writeAudit place.create (after includes tags); COMMIT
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
  C->>S: id, patch (any subset of fields), staff
  S->>DB: BEGIN; SELECT ... FOR UPDATE (missing -> PlaceNotFoundError)
  S->>S: can(place.edit, place's destination) else PlacePermissionError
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

Only the fields present in the patch are written; absent fields keep their values (no schema defaults on update). Empty patch (or a name equal to the current one with nothing else) returns the row unchanged, without audit or revalidation.

### Tags on update

`updatePlace(id, { ..., tagSlugs, authorVerified })`: when `tagSlugs` is given **or the category changes**, `resolvePlaceTags` works out the new set for the (new) category: the sent slugs (validated, BR-20) plus the place's inactive tags that still apply (BR-20b); with `tagSlugs` undefined and a new category it is the current tags minus those that don't apply (BR-20a). The result is compared with the current set (sorted, de-duplicated): different → `place_tags` rows replaced and the audit `before`/`after` carry `tags`; the same → nothing is written. The edit form always sends the hidden `tags` field (only the tags shown for the chosen category). A tags-only change still bumps `updated_at` and, for an approved place, revalidates the public data like any other edit. On merge the survivor gains the duplicate's tags that apply to its category (`mergeableTags`, BR-20c).

`authorVerified` (BR-23): `true` on an unverified place → `verified_at = now()`, `verified_by = staff.id`; `false` on a verified place → both null; otherwise unchanged. A change calls `authorize(place.approve)`.

### Tags to visitors

`queryPublicPlaces` loads the places' **active** tags and all `tag_groups` (two extra queries, no N+1). Each tag is placed under the first of its groups that applies to the place's category (`groupForCategory`; "Chain" shows under Kitchen on a Food place) and dropped if none does. `Place.labels` = `{ slug, label, icon, group, groupSlug, single, scoped }`, sorted by group then tag order. The place page shows the pick-one tag (Price) in the category line ("Food · ₱₱", full label as the tooltip) and the rest as chips under their group headings (`PlaceTags`). The city page (`PlaceList`) filters with `?category=` (a category, `verified` or `gems`) and `?tag=` together; tag chips are Good for + Vibe, plus the category's own groups once a category is picked, only tags used by a place in view, at most 10 (most used). Old `?category=tag-<slug>` links still work.

### Settings → Tags

`/admin/settings/tags` (`category.manage`): `createTagGroup` / `updateTagGroup` (label, pick-one, categories; making a group pick-one is refused while a place has two of its tags), `createTag` (slug from the label, appended to the group), `renameTag` (label, and the icon when the form sends one), `moveTag` (swap with the neighbour in its own group, renumbering 0..n), `setTagActive`. Each: zod, a transaction with an audit entry (`tag_group.create|update`, `tag.create|rename|icon|move|activate|deactivate`), then `revalidatePath` of the page and `revalidatePublicData` for every destination.

## Status changes

All need `place.approve` in the place's destination, lock the row, and are idempotent (a repeat returns the row without audit or revalidation).

| Function | From → to | Audit | Revalidates |
|---|---|---|---|
| `approvePlace(id, staff)` | `pending` / `hidden` → `approved`; sets `published_at` if unset. `rejected` → error ("re-open it before approving"); `merged` → error | `place.approve` | yes |
| `rejectPlace(id, staff, reason?)` | `pending` → `rejected`; anything else → error | `place.reject` with `reason` | no (never public) |
| `hidePlace(id, staff, reason?)` | `approved` → `hidden` | `place.hide` with `reason` | yes |
| `unhidePlace(id, staff)` | `hidden` → `approved` (keeps `published_at`) | `place.unhide` | yes |
| `reopenPlace(id, staff)` | `rejected` → `pending` | `place.reopen` | no |

The admin UI offers only the valid buttons per status and requires a note to reject. Hiding also happens from the queue when staff mark a report handled with "hide" (reason `Report: <reason>`).

## Merge (duplicate into survivor)

```mermaid
sequenceDiagram
  participant C as Caller
  participant S as mergePlaces(source, target)
  participant DB as Postgres
  C->>S: sourceId, targetId, staff
  S->>DB: BEGIN; lock both rows in sorted id order (no deadlock between opposite merges)
  S->>S: can(place.approve) on both destinations
  S->>S: refuse self-merge, source already merged, target merged/rejected, approved source into non-approved target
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

## Categories migration (2026-12-26, `0010_four_categories`)

Data-only, re-runnable, safe on a fresh database: (1) upsert food / sports / clothing / events with names, plurals, icons and order; (2) move places (and pending suggestions' `categoryId`) in the nine retired categories to food; (3) delete the Outdoors and Stay type groups (their `place_tags` first, then other tags' `also_in` links, the tags, the groups); (4) any other group scoped to a retired category follows its places to food (every-category groups stay every-category); (5) Coffee & craft and Kitchen → food, Drinks → food + events, Chain loses "also in Kitchen"; (6) delete the retired categories. The new groups and tag icons come from `npm run db:seed`. Checked from scratch on a throwaway database (`wtglg_tmp_check`: migrate, seed twice, then dropped) and on the local one. `places-backup load` maps a retired category slug to food (`legacyCategories` in `reference-data.ts`).

## Owner verified

Set and cleared as described in [business-consent](../business-consent/data-flow.md#owner-verified). Staff removal: the editor's Highlights card has an "Owner verified" switch, enabled only when the place is owner verified and the staff member has `place.approve`; switching it off posts `ownerVerified=false` → `updatePlaceAction` (refuses without `place.approve`) → `updatePlace` → `clearOwnerVerified(tx, id, staff, "staff")` inside the update transaction, then the usual revalidation.
