# Places — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | Visitors see a place only if `status = approved` **and** its destination `is_active`. | `queryPublicPlaces` in `web/src/lib/data/index.ts` | Plan §1: nothing reaches the public until approved. Tested in `web/src/lib/data/index.test.ts`, `web/e2e/visitor.spec.ts`. |
| BR-2 | New places are `pending` unless a **staff** actor passes `approve: true` ("create and approve"). | `createPlace` | Plan §2 "one pipeline": staff skip the wait, not the checks. |
| BR-3 | `published_at` is set on first approval and never cleared. | `createPlace`, `approvePlace` | Marks "this URL has been public" (BR-6). |
| BR-4 | A place belongs to exactly one destination and one category; both FKs required. Destination must exist or create fails with `PlaceValidationError`. | schema, `createPlace` | |
| BR-5 | Slug is unique within a destination and derived from the name (see place-identity BR-5..BR-8). The destination cannot be changed by `updatePlace` (not in the patch schema). | `places_destination_slug_key`, `patchSchema` | URLs are `/<destination>/<place>`. |
| BR-6 | Renaming a **published** place writes `slug_redirects(old → place)`; renaming an unpublished one does not. Renaming back to an earlier slug deletes that redirect. | `updatePlace` | Old public links keep working (once a route reads redirects, see known gaps). |
| BR-7 | Changing phone or website keeps the derived `phone` / `website_domain` identifiers in step, and fails if the new value belongs to another place. | `updatePlace` | Identity stays accurate after edits. |
| BR-8 | `lat` and `lng` change together or not at all. | `updatePlace` | Half a coordinate is always a bug. |
| BR-9 | Merged places are read-only: edit and approve throw `InvalidPlaceStateError`. | `updatePlace`, `approvePlace` | Edit the survivor. |
| BR-10 | Only `pending` places can be rejected; published places are hidden or edited instead. Reject and approve are idempotent. | `rejectPlace`, `approvePlace` | |
| BR-11 | Merge moves photos, identifiers, plan items and redirects to the survivor; the source becomes `merged` with `merged_into_id`. Earlier merges into the source are repointed to the survivor (no chains). Target keeps its cover. Cannot merge into a merged or rejected place, or into itself. | `mergePlaces` | Plan M6 "merge moves photos and identifiers". |
| BR-12 | Every mutation writes one `audit_log` row (`place.create/update/approve/reject/merge`); updates log only changed keys. | `writeAudit` calls in `service.ts` | Plan §2 audit trail. |
| BR-13 | Public caches are expired after commit, only when the change is visible (approved create, edit of an approved place, approve, merge). | `revalidatePublicData` calls | Read-your-own-writes for visitors; see [discovery](../discovery/business-rules.md). |
| BR-14 | Input limits: name 1–120, description ≤2000, area ≤120, address ≤300, phone ≤40, website ≤300, hours ≤200, tip ≤300; lat −90..90, lng −180..180. Text is trimmed; empty optional text becomes `null`. | zod `placeFields` in `service.ts` | |
| BR-15 | In visitor lists, places with at least one approved photo sort before places without; otherwise oldest `published_at` first, then name. | `queryPublicPlaces` | "The list sells with pictures." |

## Edge cases

- **Concurrent create with the same name**: `slugFor` checks then inserts without a lock, so two transactions can pick the same slug. The second fails on `places_destination_slug_key` with a raw Postgres unique violation (not a `PlaceError`). Same for two concurrent inserts of one identifier (`place_identifiers_kind_value_key`). Callers should catch and retry or show a friendly error.
- **Rename of a published place, then another place takes the old name**: the old slug is reserved by the redirect, so the new place gets `-2` (tested: "does not reuse a slug that redirects to another place").
- **Merge across destinations** is allowed. The redirect is written under the source's destination but points at a place in another destination; a future redirect route must build the URL from the target's destination.
- **Merging a pending duplicate into an approved place** revalidates both destinations even if nothing public changed; harmless.
- **Re-approving** a `hidden` or `rejected` place is allowed and keeps the original `published_at`.
- **Empty `area`** renders as `", Siargao"` on the detail page and `"Café · "` on cards (`web/src/app/[city]/[place]/page.tsx`, `web/src/components/PlaceCard.tsx`).
- **Seed re-runs** overwrite content fields of sample places (name, description, coordinates…) with the sample values; manual edits to seeded places are lost on the next `db:seed`.
- **Plans keep a snapshot** (`toPlanItem`: slug, name, lat/lng) in localStorage; after a rename the plan's link uses the old slug and 404s until redirects are served.

## Known gaps

- No Places admin UI (M2 screen not built); the service is tested but unused by the app.
- No "hide" / "unhide" function, although `hidden` is a status and visitor reads exclude it.
- No route reads `slug_redirects` yet: renamed or merged places 404 at their old URL.
- Service does not enforce permissions (see [roles](./roles.md)).
- `CategorySlug` is a closed TypeScript union of the 10 launch slugs; a category created in admin with another slug has no icon (`CategoryIcon` would render `undefined`) and shows its slug instead of a name via `categoryName`.

## Open questions

- Plan §7 Q3: are opening hours and price level required at launch? (Currently `hours` is optional free text and there is no price level.)
- Should a published place be "hidden" by a moderator, and does hiding revalidate and keep plan items?
