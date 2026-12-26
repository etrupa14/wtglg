# Trip plans — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | No login needed. Plans are edited in this browser's localStorage under `wtglg.v2` (works offline, instant) and synced to the server in the background, owned by the anonymous guest cookie. | `web/src/lib/plans/store.ts`, `web/src/app/plans/actions.ts` | MVP guest-first, offline-first (M5) |
| BR-2 | "Add"/"Save" puts the place in **My places**, the newest plan with no city (`destinationSlug ""`); created on first use. Older per-city plans are never touched by "Add". Server: a null destination reads back as `""` (`toPlan`). | `addToPlan`, `myPlacesPlan`, `MY_PLACES`; `toPlan` in `server.ts` | 2026-12-26: places-first, trips cross city lines (Pasig then Makati) |
| BR-3 | A place appears at most once per plan, matched by database id or by `destinationSlug/slug` (so legacy `pl_<slug>` stops are recognised). Adding a place that is there as a legacy stop upgrades it to the database id and keeps its note. The server also keeps a place once per plan (`plan_items` PK). | `sameItem`, `dedupeItems`, `addToPlan`; `syncPlans` | — |
| BR-4 | A place shows as "in your plan" if any plan (any destination) contains it (`sameItem`); the card toggle removes it from that plan. | `isInAnyPlan`, `AddButton`, `PlaceActions` | — |
| BR-5 | Plan items are snapshots (name, slug, category, tone, coordinates) taken when added; plans render without fetching. After a sync the server's resolved snapshot replaces the local one (local colour tone kept). | `toPlanItem`; `mergeServerPlans` | Fast and offline |
| BR-6 | Stops are ordered manually by drag and drop or the up/down buttons; order is the route order. | `reorderItems`, `moveItem`, `PlanDetail` | Up/down keeps it usable on keyboard and touch |
| BR-7 | Renaming to a blank name keeps the old name; names are cut at 80 characters (`MAX_NAME`). The server falls back to "My plan" for a blank name. | `renamePlan`, `createPlan`; `planSchema` in `server.ts` | — |
| BR-8 | Each stop can have a note of up to 280 characters (`MAX_NOTE`); a blank note is removed. Notes are synced and shown on the `/p/<token>` page. | `setNote`; `itemSchema` in `server.ts` | — |
| BR-9 | Limits: 50 plans in the browser (`MAX_PLANS`), 50 stops per plan (`MAX_ITEMS`); "Add" does nothing when the plan is full. The server keeps at most 100 plans per guest; new plans beyond that are not stored (no error). | `types.ts`, `parseState`, `addToPlan`; `MAX_PLANS_PER_GUEST` in `server.ts` | Bounded storage |
| BR-10 | One stop → directions from the visitor's current location. Two or more → origin = first stop, destination = last, the rest as waypoints. | `directionsUrl`, `routeUrls` in `web/src/lib/maps.ts` | Google Maps URLs, no API key |
| BR-11 | Google Maps allows 9 waypoints, so routes longer than 11 stops are split into parts of up to 11; each part starts at the previous part's last stop. Every part gets a button: "Open route part 2 of 3 (stops 11–21)". Same on the plan page and both shared pages. | `MAX_WAYPOINTS`, `routeUrls`, `routePartLabel` | Maps waypoint limit |
| BR-12 | Distances are straight-line (haversine), labelled as such: per leg, and "About N km in total" for 2+ stops. | `distanceKm`, `formatDistance`, `totalDistanceKm` | No routing API |
| BR-13 | Sync: the whole plan is sent; the server writes it only if the client's `updatedAt` is newer than the stored one (last write wins per plan; no merge inside a plan). Client timestamps are capped at "now". The browser applies the same rule when merging the server's answer. | `syncPlans`; `mergeServerPlans` | Simple, predictable conflicts |
| BR-14 | The guest id always comes from the httpOnly `wtg_guest` cookie, never from the client. A plan id owned by another guest is never written; it comes back in `rejected` and the browser gives that plan a new id and uploads it again. Updates are guarded by guest id in the SQL statement. | `syncPlansAction`, `syncPlans`, `apply` in `store.ts` | Ownership without accounts |
| BR-15 | A sync with nothing to write only reads; it never creates a guest. The first write creates the guest (and cookie); new guests are capped at 20 per IP per 10 minutes. Plan writes are capped at 60 per minute per guest. | `syncPlansAction`, `newGuestLimiter`, `writeLimiter` | No guest rows for drive-by visitors; abuse limits |
| BR-16 | Only approved places in active destinations are stored, returned or shown. On sync, stops resolve by database id, else by `destination/slug` (legacy `pl_*` ids); anything else is dropped. | `resolvePlaces`, `loadItems` in `server.ts` | Visitors never see unapproved places |
| BR-17 | A plan deleted in the browser is remembered in `deleted` until the server confirms the delete, so it isn't restored by the next merge. | `deletePlan` in store, `apply`, `mergeServerPlans` | — |
| BR-18 | Plans that exist only on the server (localStorage cleared, same cookie) are added back on the next load. | `mergeServerPlans` | Recovery without accounts |
| BR-19 | Every server plan gets a stable, unguessable share token (16 random bytes, base64url, 22 chars) on first sync; the share link is `/p/<token>`. "Share plan" syncs first; offline it falls back to the long `/plans/shared?name=&stops=` link (no notes). | `newShareToken`, `shareUrl`, `ensureShareUrl` | Short links, notes included |
| BR-20 | `/p/<token>` is public to anyone with the link, read-only, `noindex`, shows name, destination, stops and notes, never the guest identity. Unknown or malformed tokens show "We couldn't find that plan". | `getSharedPlan`, `web/src/app/p/[token]/page.tsx` | Share with friends, not search engines |
| BR-21 | Legacy `/plans/shared` links still work: at most the first 20 distinct stop references and an 80-char name; a reference must be exactly `destination/slug`; resolved in one query (`getPlacesByRefs`); stops that don't resolve to an approved place in an active destination are dropped; order follows the link. | `MAX_STOPS` in `web/src/app/plans/shared/page.tsx`, `getPlacesByRefs` | Old links keep working |
| BR-22 | "Save to my plans" (either shared page) creates a new, independent plan with the shared name, the first stop's destination and the shown snapshots. | `CopyPlanButton` | — |
| BR-23 | Plans are per browser; open tabs stay in sync via the `storage` event. | `subscribe` in store | — |
| BR-24 | Storage migration: on first load a `wtglg.v1` entry is parsed and written as `wtglg.v2`. v1 plans had 8-character ids, so they get a new UUID; duplicate stops are collapsed; malformed plans and items are dropped. | `start`, `readRaw`, `parseState` | Server plan ids are UUIDs |

## Edge cases

- **Legacy `pl_*` items** (before the database, sample data used ids like `pl_<slug>`) are matched by `destination/slug` locally and resolved to real place ids on the first sync; after that the server's version replaces them.
- **Stale snapshots:** a renamed place keeps its old name in a local plan until the next sync replaces the snapshot.
- **Places that become unapproved** (rejected, hidden) are dropped from the server plan on the next write and are not returned by `listPlans`/`getSharedPlan`, so they also disappear from the browser after the next sync.
- **Merged places:** `mergePlaces` re-points server `plan_items` to the kept place (dropping the row when the plan already has it) but does not touch `plans.updated_at`. A browser whose copy is not newer takes the server's items on its next sync, so the stop follows the merge. But if the browser changes that plan first, its newer copy still names the merged place, which `syncPlans` drops; and plans that never reached the server keep pointing at the merged place until their first sync drops it. So merged stops are often dropped rather than redirected (known gap).
- **Old v1 plan URLs change:** `/plans/<8-char id>` from before the migration show "Plan not found"; the plan itself is in My plans under its new UUID (known gap).
- **localStorage cleared, cookie kept:** plans come back on the next sync. Cookie lost too: plans on the server are unreachable from that browser except through their share links.
- **Lost cookie, local plans kept:** the next write mints a new guest; plan ids owned by the old guest are `rejected` and re-uploaded under new ids, so share tokens change.
- **Not found before sync:** My plans and the plan page show "Loading…" until the first sync finishes, so a plan that only exists on the server isn't reported missing.
- **Offline / server error:** edits keep working locally; `SyncNote` appears and sync retries every 30 s and when the browser comes back online.
- **Over the plan cap:** creating a 51st plan in one browser drops a plan from local state on the next read (`parseState` keeps 50); plans past 100 per guest are not stored on the server and get no share token.
- **Long legacy shared links:** stops after the 20th are not shown; the copy holds only the shown stops.
- **Mixed destinations:** a shared plan may list stops from several destinations; the copy is filed under the first stop's destination.
- **Corrupt localStorage** JSON is treated as empty; the next write overwrites it.
- **Not hydrated:** server render and first client render show no plan UI (prevents mismatches).
- **Clock skew:** a client clock in the future is capped at server "now", so the local copy stays "newer" until the next edit.

## Open questions

- Should a place be in at most one plan, or one per plan (current toggle removes from the first plan found)?
- Always redirect stops of a merged place to the surviving place (in the browser and in `syncPlans`) instead of dropping them?
- Accounts claiming guest plans (cross-device), and retention of plans of inactive guests.
