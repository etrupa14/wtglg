# Cities (destinations) — data flow

## 1. Admin creates or edits a destination

```mermaid
sequenceDiagram
  actor A as Admin
  participant F as DestinationForm
  participant Act as createDestination / updateDestination
  participant DB as Postgres
  A->>F: slug, name, kind, province, island group, lat, lng, tagline, active, sort order
  F->>Act: FormData (server action)
  Act->>Act: requireCan("destination.manage") -> 404 for non-admins
  Act->>Act: destinationSchema.safeParse -> field errors back to the form
  Act->>DB: BEGIN; INSERT (or SELECT ... FOR UPDATE + UPDATE); writeAudit destination.create/update (before, after); COMMIT
  alt unique violation on slug
    Act-->>F: "That slug is already used by another destination."
  end
  Act->>Act: revalidatePath("/admin/destinations")
  Act->>Act: revalidatePublicData([slug]) (old and new slug on a rename)
  Act-->>F: { ok, message }
```

The schema refuses reserved slugs (`RESERVED_DESTINATION_SLUGS`). After commit the action expires the `places`, `categories` and `destination:<slug>` tags, so the public site shows the change on the next request (see [discovery](../discovery/business-rules.md)). Category actions expire the tags of every destination, because a category's name shows on places everywhere.

## 2. How a destination becomes visible

```mermaid
sequenceDiagram
  participant Admin
  participant Mod as Staff (place service)
  participant DB as Postgres
  participant Pub as listDestinations / getDestination
  Admin->>DB: is_active = true
  Mod->>DB: approve first place in the destination (revalidates "places" + "destination:<slug>")
  Pub->>DB: WHERE is_active AND (select count approved places) > 0
  Pub-->>Pub: appears in picker, /<slug> renders, place pages render
```

An active destination is public even with no approved places yet (its page shows an empty state); approved places in an inactive destination are invisible.

## 3. Seed

`npm run db:seed` inserts the 25 reference cities (`web/scripts/reference-data.ts`; the densest in Luzon and Visayas, see [reference list](./reference-data.md)) that are missing, by slug (`on conflict do nothing`), so it is production-safe and never overwrites admin edits. All 25 are active on first insert, `sort_order` = density rank (1 = Manila). It never deletes: destinations from the earlier list (siargao, el-nido, ...) stay where they already exist. Sample places are a separate test/CI step (`npm run db:seed:sample`), which also inserts the sample-only destinations those places need (siargao, el-nido, cebu-city, baguio, taguig-bgc).
