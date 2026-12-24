# Places — architecture

```mermaid
flowchart LR
  subgraph callers["Callers (future)"]
    AdminUI["Admin places screen (M2, not built)"]
    Queue["Moderation queue (M6)"]
    Seed["scripts/seed.ts"]
  end
  subgraph lib["web/src/lib/places"]
    Service["service.ts\ncreate / update / approve / reject / merge"]
    Matches["matches.ts\nfindMatches"]
    Errors["errors.ts"]
  end
  Identity["lib/identity\nnormalize, slugify, identifiers, scoreMatch"]
  Audit["lib/audit.ts\nwriteAudit"]
  Data["lib/data\nrevalidatePublicData"]
  DB[("Postgres\nplaces, place_identifiers,\nslug_redirects, photos, plan_items, audit_log")]

  AdminUI --> Matches
  AdminUI --> Service
  Queue --> Service
  Seed -->|"direct upsert, bypasses service"| DB
  Service --> Identity
  Matches --> Identity
  Service --> Audit
  Service -->|"after commit"| Data
  Service --> DB
  Matches --> DB
```

Today the only callers of the service are its tests (`web/src/lib/places/places.test.ts`). The seed script writes `places` directly.

## web/ — server code

| Component | Path | Responsibility |
|---|---|---|
| Public entry | `web/src/lib/places/index.ts` | Re-exports the service, `findMatches`, errors and types. Marked `server-only`. |
| Place service | `web/src/lib/places/service.ts` | `createPlace`, `updatePlace`, `approvePlace`, `rejectPlace`, `mergePlaces`. Each runs in one transaction, writes an audit entry, then revalidates public caches after commit. Input validated with zod. |
| Duplicate lookup | `web/src/lib/places/matches.ts` | `findMatches(query)`: candidate places by identifier, 500 m radius or similar name, ranked by `scoreMatch`. See [place-identity](../place-identity/README.md). |
| Errors | `web/src/lib/places/errors.ts` | `PlaceError` base; `PlaceNotFoundError`, `InvalidPlaceStateError`, `PlaceValidationError`, `DuplicateIdentifierError` (carries the owning place). |
| DB types | `web/src/lib/places/db.ts` | `Executor` (pool or tx), `Actor` (`staff` / `guest` / `system` + id), `CreateActor` (`approve?`). |
| Audit | `web/src/lib/audit.ts` | `writeAudit(tx, …)` used by every mutation. |
| Cache invalidation | `web/src/lib/data/index.ts` → `revalidatePublicData` | Expires `places` and `destination:<slug>` tags. |
| Schema | `web/src/db/schema.ts` → `places` | Table, enums (`place_status`), indexes. |
| Visitor shape | `web/src/lib/types.ts` → `Place` | What pages receive (lat/lng object, tags, approved photos). |
| Admin stub | `web/src/app/admin/(console)/places/page.tsx` | Gated by `place.edit`; shows "Coming in a later milestone". |
| Sample data | `web/src/lib/data/sample.ts`, `web/scripts/seed.ts` | 12 destinations, 36 sample places (35 approved, 1 pending `secret-beach-unverified`; landmarks real, businesses invented), Wikimedia Commons photos. |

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
| `is_hidden_gem`, `is_community_pick` | Staff-set flags, surface as `tags: ["gem" \| "community"]` |
| `status` | `pending` (default) · `approved` · `rejected` · `hidden` · `merged` |
| `merged_into_id` | Survivor of a merge (self FK) |
| `created_by_id` | Staff user (null for guest/system) |
| `published_at` | Set on first approval, never cleared; drives whether renames write a redirect |
| `created_at`, `updated_at` | |

Index `places_destination_status_idx (destination_id, status)` serves the visitor lists.

Differences from the plan (`docs/plans/mvp-build-plan.md` §4): `city_id` became `destination_id`; `hours jsonb` became free text; `price_level` was dropped; `area`, `tip`, `is_hidden_gem`, `is_community_pick` were added.

## External dependencies

None. No geocoding, no Google APIs. Coordinates are entered by hand.
