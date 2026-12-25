# Cities (destinations) — architecture

```mermaid
flowchart LR
  subgraph admin["web/src/app/admin/(console)"]
    DPage["destinations/page.tsx\nlist + form"]
    DForm["DestinationForm.tsx (client)"]
    DAct["destinations/actions.ts\ncreateDestination / updateDestination"]
    CAct["categories/actions.ts\ncreateCategory / updateCategory"]
  end
  Schemas["admin/_lib/schemas.ts\ndestinationSchema, categorySchema, slugSchema"]
  Perm["lib/permissions.ts can()\nlib/auth/session.ts requireCan()"]
  Audit["lib/audit.ts"]
  Seed["scripts/seed.ts + scripts/reference-data.ts"]
  Data["lib/data\nlistDestinations, getDestination,\nlistDestinationParams"]
  DB[("destinations\nstaff_scopes\ncategories")]
  Public["/  ·  /[city]  ·  /near"]

  DPage --> DForm --> DAct
  DAct --> Schemas & Perm & Audit
  CAct --> Schemas & Perm & Audit
  DAct --> DB
  CAct --> DB
  Seed --> DB
  Data --> DB
  Public --> Data
```

## Components

| Component | Path | Responsibility |
|---|---|---|
| Table | `web/src/db/schema.ts` → `destinations` | See below |
| Scopes table | `web/src/db/schema.ts` → `staff_scopes (staff_id, destination_id)` | Empty = staff member may work on every destination |
| Admin list + form | `web/src/app/admin/(console)/destinations/page.tsx`, `DestinationForm.tsx` | Table of all destinations (active and hidden) sorted by `sort_order`, name; `?edit=<id>` loads the form |
| Server actions | `web/src/app/admin/(console)/destinations/actions.ts` | `createDestination`, `updateDestination`: `requireCan("destination.manage")`, zod parse, insert/update + audit in one transaction, unique-slug error mapped to a field message, `revalidatePath("/admin/destinations")` and `revalidatePublicData` (old and new slug) |
| Form schema | `web/src/app/admin/_lib/schemas.ts` → `destinationSchema`, `slugSchema`, `RESERVED_DESTINATION_SLUGS` | Validation (see business rules). Tested in `schemas.test.ts`. |
| Categories | `web/src/app/admin/(console)/categories/{page,actions,CategoryForm}.tsx`, `categorySchema` | Same pattern; slug, name, plural, lucide icon, sort order; actions expire every destination's public tag |
| Public reads | `web/src/lib/data/index.ts` → `listDestinations`, `getDestination`, `listDestinationParams` | Active (any `placeCount`, including 0) |
| Visitor type | `web/src/lib/types.ts` → `Destination`, `IslandGroup` | |
| Reference seed | `web/scripts/reference-data.ts` → `destinations`; `web/scripts/seed.ts` | Insert missing by slug, never update |
| Static categories | `web/src/lib/categories.ts` | The 10 launch categories, also the client-side name source |

## `destinations` table

| Column | Notes |
|---|---|
| `id` uuid | FK target for places, plans, scopes, redirects |
| `slug` | Unique, globally. First URL segment. |
| `name` | Display name, e.g. "Taguig (BGC)" |
| `kind` | `city` · `municipality` · `island` · `area` |
| `province` | Free text, e.g. "Surigao del Norte", "Metro Manila"; searched by the picker |
| `island_group` | `Luzon` · `Visayas` · `Mindanao` (enum) |
| `country` | Default `PH` |
| `center` | `geometry(Point, 4326)`; used as the map/locality centre (not yet used by visitor screens beyond the type) |
| `tagline` | ≤160 chars; page meta description for `/[city]` |
| `is_active` | Default **false** |
| `sort_order` | Admin ordering; picker list order |

Differences from the plan (§2, §4): table is `destinations` not `cities`; `region` became the `island_group` enum; `tagline` added.

## External dependencies

None.
