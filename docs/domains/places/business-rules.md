# Places — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | Visitors see a place only if `status = approved` **and** its destination `is_active`. | `queryPublicPlaces` in `web/src/lib/data/index.ts` | Plan §1: nothing reaches the public until approved. Tested in `web/src/lib/data/index.test.ts`, `web/e2e/visitor.spec.ts`. |
| BR-2 | New places are `pending` unless a **staff** actor passes `approve: true` ("Save and approve" in the admin form; always for an approved community suggestion). Staff creation needs `place.edit` in the destination; creating approved also needs `place.approve`. | `createPlace` | Plan §2 "one pipeline": staff skip the wait, not the checks. |
| BR-3 | `published_at` is set on first approval and never cleared. | `createPlace`, `approvePlace` | Marks "this URL has been public" (BR-6). |
| BR-4 | A place belongs to exactly one destination and one category; both FKs required. Destination must exist or create fails with `PlaceValidationError`. | schema, `createPlace` | |
| BR-5 | Slug is unique within a destination and derived from the name (see place-identity BR-5..BR-8). The destination cannot be changed by `updatePlace` (not in the patch schema). | `places_destination_slug_key`, `patchSchema` | URLs are `/<destination>/<place>`. |
| BR-6 | Renaming a **published** place writes `slug_redirects(old → place)`, which the place page follows with a permanent redirect (`getPlaceRedirect`); renaming an unpublished one does not. Renaming back to an earlier slug deletes that redirect. | `updatePlace` | Old public links keep working (once a route reads redirects, see known gaps). |
| BR-7 | Changing phone or website keeps the derived `phone` / `website_domain` identifiers in step, and fails if the new value belongs to another place. | `updatePlace` | Identity stays accurate after edits. |
| BR-8 | `lat` and `lng` change together or not at all. | `updatePlace` | Half a coordinate is always a bug. |
| BR-9 | Merged places are read-only: edit and approve throw `InvalidPlaceStateError`; the admin detail page shows only a link to the survivor. | `updatePlace`, `approvePlace`, `[id]/page.tsx` | Edit the survivor. |
| BR-10 | Status transitions: approve `pending` or `hidden` → `approved`; reject `pending` → `rejected`; hide `approved` → `hidden`; unhide `hidden` → `approved`; re-open `rejected` → `pending`. Anything else throws `InvalidPlaceStateError` (e.g. a rejected place must be re-opened before it can be approved; a published place is hidden, never rejected). Every transition is idempotent (repeating it changes nothing and writes no audit). | `approvePlace`, `rejectPlace`, `hidePlace`, `unhidePlace`, `reopenPlace` | Hidden keeps the URL, photos and plan items; rejection is for things that were never public. |
| BR-10a | In the admin UI every status change is confirmed first. Reject needs a note (≤500 chars), hide takes an optional one; the note is stored as `reason` in the audit `after`. | `StatusActions.tsx`, `placeStatusAction` | A history entry should say why. |
| BR-11 | Merge moves photos, identifiers, plan items and redirects to the survivor; the source becomes `merged` with `merged_into_id`. Earlier merges into the source are repointed to the survivor (no chains). Target keeps its cover. Cannot merge into a merged or rejected place, or into itself; a published (`approved`) source can only be merged into an approved target. The admin UI offers merge for pending, approved and hidden places and confirms first. | `mergePlaces`, `MergePanel.tsx` | Plan M6 "merge moves photos and identifiers". |
| BR-12 | Every mutation writes one `audit_log` row (`place.create/update/approve/reject/hide/unhide/reopen/merge`); updates log only changed keys. The admin detail page shows the last 50 entries as History (who, what changed, note, merge counts). | `writeAudit` calls in `service.ts`; `getPlaceDetail` | Plan §2 audit trail. |
| BR-13 | Public caches are expired after commit, only when the change is visible (approved create, edit of an approved place, approve, hide, unhide, merge). | `revalidatePublicData` calls | Read-your-own-writes for visitors; see [discovery](../discovery/business-rules.md). |
| BR-14 | Input limits: name 1–120, description ≤2000, area ≤120, address ≤300, phone ≤40, website ≤300, hours ≤200, tip ≤300; lat −90..90, lng −180..180. Text is trimmed; empty optional text becomes `null`. | zod `placeFields` in `service.ts` | |
| BR-15 | In visitor lists, places with at least one approved photo sort before places without; otherwise oldest `published_at` first, then name. | `queryPublicPlaces` | "The list sells with pictures." |
| BR-16 | The service enforces permissions itself: every function takes the staff actor and checks `can()` for the place's destination (`place.edit` for create/update, `place.approve` for approve/reject/hide/unhide/reopen/merge, and for "create approved"; both destinations for a merge). A denial throws `PlacePermissionError`. Server actions check first with `requireCan` (404); the service is the backstop. | `authorize()` in `service.ts` | No caller (admin action, queue, future import) can skip the check. Tested in `places.test.ts` "permissions". |
| BR-17 | A partial update changes only the fields it names; fields it leaves out keep their values (the patch schema has no defaults). | `patchSchema` in `service.ts` | Fixed bug: the patch used to re-apply create defaults and blank `description`, `area` and `address`. Tested: "a partial update leaves every field it doesn't mention untouched". |
| BR-18 | On edit, the destination and the identifiers are read-only. Phone and website stay editable (their derived identifiers follow, BR-7); Facebook, Instagram, Threads and Google place id can be set only on create (or arrive through a merge). | `PlaceForm.tsx`, `editFormSchema` | A place stays in its destination; misfiled places are merged. |
| BR-19 | Staff see and edit only places in destinations where they have `place.edit`; the list, the merge search and the duplicate-check "open" link are filtered the same way. An unknown id and a place outside scope both 404. | `editableDestinations`, `searchMergeTargets`, `checkDuplicates`, `[id]/page.tsx` | Scoped moderators (see [staff-access](../staff-access/README.md)). |

## Edge cases

- **Concurrent create with the same name**: `slugFor` checks then inserts without a lock, so two transactions can pick the same slug. The second fails on `places_destination_slug_key` with a raw Postgres unique violation (not a `PlaceError`). Same for two concurrent inserts of one identifier (`place_identifiers_kind_value_key`). The admin actions turn it into "Someone saved a place with the same name or identifier a moment ago. Try again."; other callers see the raw error.
- **Rename of a published place, then another place takes the old name**: the old slug is reserved by the redirect, so the new place gets `-2` (tested: "does not reuse a slug that redirects to another place").
- **Merge across destinations** is allowed. The redirect is written under the source's destination but points at a place in another destination; `getPlaceRedirect` builds the URL from the target's destination, so the old link lands on the right page.
- **Merging a pending duplicate into an approved place** revalidates both destinations even if nothing public changed; harmless.
- **Approving a hidden place** (or unhiding it) keeps the original `published_at`. A `rejected` place can't be approved directly: re-open it first.
- **Live duplicate check** runs only on the create form, after a name (2+ chars) and both coordinates are filled in; if it fails the form says so and saving still works (identifier collisions are checked again on save).
- **Edit form posts every field**: clearing an optional box (phone, website, hours, tip) sets it to `null`; an empty description/area/address is saved as `""`.
- **Empty `area`** is left out of the detail line and the card meta (no stray separators).
- **Seed re-runs** overwrite content fields of sample places (name, description, coordinates…) with the sample values; manual edits to seeded places are lost on the next `db:seed`.
- **Plans keep a snapshot** (place id, slug, name, lat/lng) in the browser; the server rebuilds snapshots from current data on sync, so a rename shows up after the next sync, and until then the old slug redirects. Server-side plan items move to the survivor on merge; a merged place is dropped from a synced plan rather than redirected (see [trip-plans](../trip-plans/README.md)).

## Known gaps

- Facebook / Instagram / Threads / Google place id identifiers can't be added or changed on an existing place (create only, or via merge). The edit form shows them read-only.
- Submission review still works around the old partial-update bug: `patchKeepingText` in `web/src/lib/submissions/review.ts` passes the current description/area/address with every edit. Harmless now that BR-17 holds; it can be removed.
- `CategorySlug` is a closed TypeScript union of the 10 launch slugs; a category created in admin with another slug gets the map-pin fallback icon, and labels come from the database name (`placeCategoryName`) or a readable form of the slug.
- No bulk actions on the list (approve or hide several places at once).

## Open questions

- Plan §7 Q3: are opening hours and price level required at launch? (Currently `hours` is optional free text and there is no price level.)
