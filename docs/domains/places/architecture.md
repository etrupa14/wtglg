# Places — architecture

```mermaid
flowchart LR
  subgraph callers["Callers"]
    AdminUI["Places admin\n/admin/places (list, new, [id])"]
    Queue["Submission review\nlib/submissions/review.ts"]
    Suggest["Suggest a place\nlib/submissions/service.ts"]
    Seed["scripts/seed.ts"]
  end
  subgraph lib["web/src/lib/places"]
    Service["service.ts\ncreate / update / approve / reject /\nhide / unhide / reopen / merge\n(authorize via can())"]
    Matches["matches.ts\nfindMatches"]
    Errors["errors.ts"]
  end
  Perm["lib/permissions.ts\ncan()"]
  Identity["lib/identity\nnormalize, slugify, identifiers, scoreMatch"]
  Audit["lib/audit.ts\nwriteAudit"]
  Data["lib/data\nrevalidatePublicData"]
  DB[("Postgres\nplaces, place_identifiers,\nslug_redirects, photos, plan_items, audit_log")]

  AdminUI --> Matches
  AdminUI --> Service
  Queue --> Service
  Suggest --> Matches
  Seed -->|"direct upsert, bypasses service"| DB
  Service --> Perm
  Service --> Identity
  Matches --> Identity
  Service --> Audit
  Service -->|"after commit"| Data
  Service --> DB
  Matches --> DB
```

Callers of the service: the Places admin server actions (`web/src/app/admin/(console)/places/actions.ts`) and submission review (`web/src/lib/submissions/review.ts`: `createPlace` for an approved suggestion, `updatePlace` for an approved edit, `hidePlace` for a report). `findMatches` is also called when a visitor suggests a place (`web/src/lib/submissions/service.ts`). The seed script writes `places` directly.

## web/ — server code

| Component | Path | Responsibility |
|---|---|---|
| Public entry | `web/src/lib/places/index.ts` | Re-exports the service, `findMatches`, `NON_MATCHABLE_STATUSES`, errors, types and the tag readers (`listTagGroups`, `placeTagSlugs`) and `TagValidationError`. Marked `server-only`. |
| Tags | `web/src/lib/places/tags.ts`, `tag-rules.ts` | `listTagGroups(executor, { activeOnly })` (groups in order, each with its tags incl. `also_in` ones, `home` flag), `placeTagSlugs` (group, then tag order), `resolvePlaceTags(tx, { wanted, categoryId, current })` (BR-20..20b), `mergeableTags`, `setPlaceTags`. `tag-rules.ts` (client-safe): `groupAppliesTo`, `groupForCategory`, `shortTagLabel`. |
| Feature flag | `web/src/lib/feature-flags.ts` | `facebookFetchEnabled()`: `FACEBOOK_FETCH_ENABLED === "true"`. Read by the add/edit/import pages (to show the buttons) and by `startAddPlace`, `refetchFromFacebook`, `fetchFacebookDetails` (to refuse). |
| Place service | `web/src/lib/places/service.ts` | `createPlace`, `updatePlace`, `approvePlace`, `rejectPlace`, `hidePlace`, `unhidePlace`, `reopenPlace`, `mergePlaces`. Every function takes a `StaffActor` (create: a `CreateActor`) and calls `authorize()` → `can()` against the touched place's destination, throwing `PlacePermissionError`. Each runs in one transaction (row locked `FOR UPDATE`), writes an audit entry, then revalidates public caches after commit. Input validated with zod; the patch schema has no defaults, so partial updates only touch the fields they name. |
| Duplicate lookup | `web/src/lib/places/matches.ts` | `findMatches(query)`: candidate places by identifier, 500 m radius or similar name, ordered (identifier hits, then name similarity, then distance) before the 50-row cap, ranked by `scoreMatch`. See [place-identity](../place-identity/README.md). |
| Errors | `web/src/lib/places/errors.ts` | `PlaceError` base; `PlaceNotFoundError`, `InvalidPlaceStateError`, `PlaceValidationError`, `DuplicateIdentifierError` (carries the owning place), `PlacePermissionError` (action + destination). |
| DB types | `web/src/lib/places/db.ts` | `Executor` (pool or tx), `Tx`, `CreateActor` (`{ type: "staff", staff: StaffActor, approve? }` or `{ type: "guest" \| "system", id? }`). |
| Audit | `web/src/lib/audit.ts` | `writeAudit(tx, …)` used by every mutation. |
| Cache invalidation | `web/src/lib/data/index.ts` → `revalidatePublicData` | Expires `places` and `destination:<slug>` tags. |
| Schema | `web/src/db/schema.ts` → `places` | Table, enums (`place_status`), indexes. |
| Visitor shape | `web/src/lib/types.ts` → `Place` | What pages receive (lat/lng object, `tags` = gem/community flags, `tags` also has `verified` first when author verified, `verifiedAt`, `labels` = staff-picked tags `{ slug, label, group, groupSlug, single, scoped }` in display order, approved photos). |
| Sample data | `web/src/lib/data/sample.ts`, `web/scripts/seed-sample.ts` | 5 sample-only destinations (`sampleDestinations`) plus the reference cities manila/makati, 36 sample places (35 approved, 1 pending `secret-beach-unverified`; landmarks real, businesses invented), Wikimedia Commons photos. |

## web/ — Places admin (`web/src/app/admin/(console)/places/`)

| Component | Path | Responsibility |
|---|---|---|
| List page | `page.tsx` | `/admin/places`: gated by `requireCanAnywhere("place.edit")`; calm list of places in the destinations the staff member may edit (cover thumbnail, name, city, status chip), newest change first, 25 per page. Merged places are left out unless the status filter asks for them. |
| Filters | `PlacesFilters.tsx`, `listFilterSchema` in `schemas.ts` | Name search (`q`, `ILIKE`, wildcards escaped) and a city filter (shown only when places exist in more than one city) up front; category and status behind a "Filters" disclosure; all in the URL. |
| Queries | `queries.ts` | `editableDestinations(staff)` (destinations where `can(place.edit)`), `allCategories()`, `allTagGroups()` (active tags by group, for the editor), `listPlaceRows` (filtered, paged; cover thumbnails in one query), `getPlaceDetail` (place, tag slugs, identifiers, last 50 audit entries with the actor's name, photo / plan-item counts, redirects, merge survivor). |
| New place | `new/page.tsx`, `PlaceEditor.tsx` (mode `add`), `add-actions.ts`, `location-actions.ts`, `page-link.ts` | `/admin/places/new`: one screen, manual entry (owner decision 2026-12-26). Optional "Facebook page link" card on top, checked on blur by `checkFacebookPage` (Page link? already a place? → "Already added: <name>" with a link, and both save buttons are disabled). "Fill from Facebook" (`startAddPlace`, fills empty fields only) appears only when `FACEBOOK_FETCH_ENABLED=true`. Live "Possible duplicate" under Basics once there is a name and a pin. Buttons: "Publish" (only for a city where the staff member has `place.approve`) and "Save as draft". Details: [place-editor.md](./place-editor.md). |
| Place detail | `[id]/page.tsx` | `/admin/places/<id>`: 404 unless `can(place.edit)` for its destination (unknown id and "not yours" look the same). Header (name, city, status, "View on site", Photos link), status actions (only with `place.approve`), details form (edit; extras under "More details"), then closed sections: Merge, Identifiers and links, History. A merged place shows only a link to its survivor. Saved banner from `?saved=`. Links to `/admin/places/<id>/photos` (see [photos](../photos/README.md)). |
| Form | `PlaceEditor.tsx`, `PlaceFields.tsx` | `PlaceEditor` is the add **and** edit form (controlled; cards Basics, About, Tags, Contact & hours, Highlights; sticky action bar). `PlaceFields` holds the controlled inputs, category chips (radios), `TagPicker` (groups for the chosen category; aria-pressed chips; a pick-one group as a segmented control; posts one hidden `tags` field with the shown tags) and switches. The single Location box is split into latitude/longitude by `applyLocationField` in `formObject`; a bad value is reported under Location. See [place-editor.md](./place-editor.md). |
| Status actions | `StatusActions.tsx` | Buttons by status (pending: Approve, Reject; approved: Hide; hidden: Unhide; rejected: Re-open), each opening an inline confirmation; reject needs a note, hide takes an optional one (max 500). |
| Merge panel | `MergePanel.tsx` | Search a target (`searchMergeTargets`: name match, not merged/rejected, not itself, in scope; max 8), shows what moves (photos, identifiers, plan entries), confirms, then redirects to the survivor. Shown for pending, approved and hidden places to staff with `place.approve`. |
| Server actions | `actions.ts` | `createPlaceAction` (validates the optional Facebook link with `checkPageLink`, passes `tagSlugs`), `checkDuplicates`, (in `add-actions.ts`: `checkFacebookPage`, `startAddPlace`; in `location-actions.ts`: `readMapsLink`; in `refetch-actions.ts`: `refetchFromFacebook`), `updatePlaceAction` (passes `tagSlugs` when the form sent `tags`), `placeStatusAction` (approve/reject/hide/unhide/reopen), `mergePlaceAction`, `searchMergeTargets`. Each re-checks with `requireCan` for the place's destination (both destinations for a merge), calls the service, and maps domain errors to form messages (`DuplicateIdentifierError` on the matching field, `PlacePermissionError` → "You can't do that in this destination."); a raw unique violation becomes "Someone saved a place with the same name or identifier a moment ago. Try again."; an unknown tag is shown under Tags. |
| Form schemas | `schemas.ts` | `createFormSchema` (+ identifier fields, `tags`, `intent` pending/approve), `editFormSchema` (`tags` optional: absent = keep), `rejectSchema` (note ≤500), `mergeSchema`, `duplicateQuerySchema`, `listFilterSchema`. |
| Helpers | `format.ts`, `StatusBadge.tsx`, `coordinates.ts` | Dates, identifier labels, status badge, `parseLatLng` / `splitPastedCoordinates`, `nameFromMapsUrl`, `looksLikeLink`, `googleMapsPinUrl`. |
| Styles | `web/src/styles/admin-places.css`, `web/src/styles/place-form.css` (the editor, `pf-*`) | |
| Tests | `actions.test.ts` (DB), `places-form.test.ts` (pure), `web/src/lib/places/places.test.ts` (DB) | |

## `places` table (`web/src/db/schema.ts`)

| Column | Notes |
|---|---|
| `id` uuid | |
| `slug` | Unique **per destination** (`places_destination_slug_key` on `(destination_id, slug)`), not globally |
| `destination_id`, `category_id` | Required FKs |
| `name`, `name_normalized` | `name_normalized` = `normalizeName(name)`; trigram GIN index `places_name_trgm` |
| `description`, `area`, `address`, `address_normalized` | Text, default `""` |
| `location` | `geometry(Point, 4326)`, read as `{ x: lng, y: lat }`; GiST index `places_location_gist`. Distance queries cast to `geography`. |
| `phone`, `website`, `hours`, `tip` | Nullable free text. `hours` is a display string, not structured. |
| `is_hidden_gem`, `is_community_pick` | Staff-set flags, surface as `tags: ["gem" \| "community"]`. `is_community_pick` is also set when a community suggestion is approved. |
| `verified_at`, `verified_by` | Author verified (migration `0006_author_verified`): when and by whom (staff user, `ON DELETE SET NULL`). Surfaces as `tags: ["verified", …]` (first) and `verifiedAt`. |
| `owner_verified_at`, `owner_verified_invite_id` | Owner verified (migration `0011_tag_icons_owner_verified`): when the business approved its preview link, and that invite (FK `business_invites`, `ON DELETE SET NULL`). Set/cleared only by `setOwnerVerified` / `clearOwnerVerified` (`web/src/lib/places/owner-verified.ts`), audited as `place.owner_verify` / `place.owner_unverify`. Surfaces as `ownerVerifiedAt`. |
| `status` | `pending` (default) · `approved` · `rejected` · `hidden` · `merged` |
| `merged_into_id` | Survivor of a merge (self FK) |
| `created_by_id` | Staff user (null for guest/system) |
| `published_at` | Set on first approval, never cleared; drives whether renames write a redirect |
| `created_at`, `updated_at` | |

Index `places_destination_status_idx (destination_id, status)` serves the visitor lists.

## `tag_groups`, `tags` and `place_tags` tables (migrations `0003_place_tags`, `0005_tag_groups`)

| Table | Columns | Notes |
|---|---|---|
| `tag_groups` | `id`, `slug` unique, `label`, `sort_order`, `single` (pick one), `category_ids uuid[]` (empty = every category; no FK) | The headings. Taxonomy in [place-editor.md](./place-editor.md#tags). |
| `tags` | `id` uuid, `slug` unique, `label`, `group_id` → tag_groups, `also_in_group_ids uuid[]`, `sort_order` (within the group), `active`, `icon` (registry key; null = never set, "" = No icon), timestamps; index `tags_group_idx` | Seeded insert-only by slug from `web/scripts/reference-data.ts` (`npm run db:seed`); managed in Settings → Tags. Migration 0005 turned the old free-text `group` into `tag_groups` rows; the seed then converted the first tag list once (see place-editor.md). |
| `place_tags` | `place_id` → places (cascade), `tag_id` → tags (cascade), PK `(place_id, tag_id)`, index `place_tags_tag_idx (tag_id)` | One row per tag on a place. The tag-id index serves "places with tag X" (filters, later search/RAG). |

Built as rows, not a text array on `places`, so a tag can be renamed in one place, grouped, ordered, and joined for filtering and retrieval.

Differences from the plan (`docs/plans/mvp-build-plan.md` §4): `city_id` became `destination_id`; `hours jsonb` became free text; `price_level` was dropped; `area`, `tip`, `is_hidden_gem`, `is_community_pick` were added.

## External dependencies

No geocoding and no Google API key. Coordinates are typed or pasted (a `lat, lng` pair or a Google Maps URL). Short share links (maps.app.goo.gl, goo.gl, g.co, share.google) are expanded on the server by `expandMapsLink` (`web/src/lib/maps-links.ts`: follows redirects by hand, Google hosts only, 5 s timeout), both on save and by `readMapsLink` for the form's pin preview and name suggestion. Facebook Graph is only called when `FACEBOOK_FETCH_ENABLED=true`.
