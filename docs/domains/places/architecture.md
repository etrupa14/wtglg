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
| Public entry | `web/src/lib/places/index.ts` | Re-exports the service, `findMatches`, `NON_MATCHABLE_STATUSES`, errors and types. Marked `server-only`. |
| Place service | `web/src/lib/places/service.ts` | `createPlace`, `updatePlace`, `approvePlace`, `rejectPlace`, `hidePlace`, `unhidePlace`, `reopenPlace`, `mergePlaces`. Every function takes a `StaffActor` (create: a `CreateActor`) and calls `authorize()` → `can()` against the touched place's destination, throwing `PlacePermissionError`. Each runs in one transaction (row locked `FOR UPDATE`), writes an audit entry, then revalidates public caches after commit. Input validated with zod; the patch schema has no defaults, so partial updates only touch the fields they name. |
| Duplicate lookup | `web/src/lib/places/matches.ts` | `findMatches(query)`: candidate places by identifier, 500 m radius or similar name, ordered (identifier hits, then name similarity, then distance) before the 50-row cap, ranked by `scoreMatch`. See [place-identity](../place-identity/README.md). |
| Errors | `web/src/lib/places/errors.ts` | `PlaceError` base; `PlaceNotFoundError`, `InvalidPlaceStateError`, `PlaceValidationError`, `DuplicateIdentifierError` (carries the owning place), `PlacePermissionError` (action + destination). |
| DB types | `web/src/lib/places/db.ts` | `Executor` (pool or tx), `Tx`, `CreateActor` (`{ type: "staff", staff: StaffActor, approve? }` or `{ type: "guest" \| "system", id? }`). |
| Audit | `web/src/lib/audit.ts` | `writeAudit(tx, …)` used by every mutation. |
| Cache invalidation | `web/src/lib/data/index.ts` → `revalidatePublicData` | Expires `places` and `destination:<slug>` tags. |
| Schema | `web/src/db/schema.ts` → `places` | Table, enums (`place_status`), indexes. |
| Visitor shape | `web/src/lib/types.ts` → `Place` | What pages receive (lat/lng object, tags, approved photos). |
| Sample data | `web/src/lib/data/sample.ts`, `web/scripts/seed.ts` | 12 destinations, 36 sample places (35 approved, 1 pending `secret-beach-unverified`; landmarks real, businesses invented), Wikimedia Commons photos. |

## web/ — Places admin (`web/src/app/admin/(console)/places/`)

| Component | Path | Responsibility |
|---|---|---|
| List page | `page.tsx` | `/admin/places`: gated by `requireCanAnywhere("place.edit")`; table of places in the destinations the staff member may edit (cover thumbnail, name/area, status, destination, category, updated), newest change first, 25 per page. Merged places are left out unless the status filter asks for them. |
| Filters | `PlacesFilters.tsx`, `listFilterSchema` in `schemas.ts` | Name search (`q`, `ILIKE`, wildcards escaped), destination, category, status; all in the URL. |
| Queries | `queries.ts` | `editableDestinations(staff)` (destinations where `can(place.edit)`), `listPlaceRows` (filtered, paged; cover thumbnails in one query), `getPlaceDetail` (place, identifiers, last 50 audit entries with the actor's name, photo / plan-item counts, redirects, merge survivor). |
| New place | `new/page.tsx` | `/admin/places/new`: `PlaceForm` with the editable destinations; "Save and approve" offered only where the staff member has `place.approve`. Explains when there is no destination or category to add to. |
| Place detail | `[id]/page.tsx` | `/admin/places/<id>`: 404 unless `can(place.edit)` for its destination (unknown id and "not yours" look the same). Status card (`StatusActions`, only with `place.approve`), details form (edit), identifiers (read-only) with the public link and old redirecting links, merge panel, history. A merged place shows only a link to its survivor. Saved banner from `?saved=`. Links to `/admin/places/<id>/photos` (see [photos](../photos/README.md)). |
| Form | `PlaceForm.tsx` | Create and edit. Destination is read-only on edit. Accepts a pasted `lat, lng` pair (or a Google Maps URL with `@lat,lng`) in either coordinate box (`coordinates.ts`). Social links (Facebook, Instagram, Threads, Google place id) are on the create form only. On create, a debounced live duplicate check calls `checkDuplicates` and lists candidates with score and reasons; a candidate with the same identifier is flagged "saving will be refused". |
| Status actions | `StatusActions.tsx` | Buttons by status (pending: Approve, Reject; approved: Hide; hidden: Unhide; rejected: Re-open), each opening an inline confirmation; reject needs a note, hide takes an optional one (max 500). |
| Merge panel | `MergePanel.tsx` | Search a target (`searchMergeTargets`: name match, not merged/rejected, not itself, in scope; max 8), shows what moves (photos, identifiers, plan entries), confirms, then redirects to the survivor. Shown for pending, approved and hidden places to staff with `place.approve`. |
| Server actions | `actions.ts` | `createPlaceAction`, `checkDuplicates`, `updatePlaceAction`, `placeStatusAction` (approve/reject/hide/unhide/reopen), `mergePlaceAction`, `searchMergeTargets`. Each re-checks with `requireCan` for the place's destination (both destinations for a merge), calls the service, and maps domain errors to form messages (`DuplicateIdentifierError` on the matching field, `PlacePermissionError` → "You can't do that in this destination."); a raw unique violation becomes "Someone saved a place with the same name or identifier a moment ago. Try again." |
| Form schemas | `schemas.ts` | `createFormSchema` (+ identifier fields, `intent` pending/approve), `editFormSchema`, `rejectSchema` (note ≤500), `mergeSchema`, `duplicateQuerySchema`, `listFilterSchema`. |
| Helpers | `format.ts`, `StatusBadge.tsx`, `coordinates.ts` | Dates, identifier labels, status badge, `parseLatLng` / `splitPastedCoordinates`. |
| Styles | `web/src/styles/admin-places.css` | |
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
| `status` | `pending` (default) · `approved` · `rejected` · `hidden` · `merged` |
| `merged_into_id` | Survivor of a merge (self FK) |
| `created_by_id` | Staff user (null for guest/system) |
| `published_at` | Set on first approval, never cleared; drives whether renames write a redirect |
| `created_at`, `updated_at` | |

Index `places_destination_status_idx (destination_id, status)` serves the visitor lists.

Differences from the plan (`docs/plans/mvp-build-plan.md` §4): `city_id` became `destination_id`; `hours jsonb` became free text; `price_level` was dropped; `area`, `tip`, `is_hidden_gem`, `is_community_pick` were added.

## External dependencies

None. No geocoding, no Google APIs. Coordinates are typed or pasted (a `lat, lng` pair or a Google Maps URL containing `@lat,lng`, parsed locally; nothing is fetched).
