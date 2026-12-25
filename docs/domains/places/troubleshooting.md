# Places — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Approved place does not show publicly | Destination `is_active = false`, or the cache was not expired | `select status, destination_id from places where slug = '…'`; check `destinations.is_active`. Direct SQL edits bypass `revalidatePublicData`, so wait for `cacheLife("minutes")` or restart the server. |
| Old link to a place 404s after a rename or merge | No `slug_redirects` row for that destination + old slug (unpublished renames write none), or the target isn't approved / its destination is inactive | `select * from slug_redirects where old_slug = '…'`; check the target place's status and destination |
| `DuplicateIdentifierError: phone "+63…" already belongs to "X"` | Another place (or the survivor of a merge) owns that identifier | It is probably the same place: merge, or fix the phone on the other record. The error carries `existing.id/slug/destinationId`. |
| Raw `duplicate key value violates unique constraint "places_destination_slug_key"` (or, in the admin form, "Someone saved a place with the same name or identifier a moment ago. Try again.") | Two creates/renames with the same name raced (slug check is not locked) | Retry the request; the second attempt gets `-2`. |
| "You can't do that in this destination." / `PlacePermissionError: Not allowed to place.approve in destination …` | The staff member lacks the action for the place's destination (scoped moderator, or a merge across destinations where they only cover one) | Check `staff_scopes` for that staff member; for a merge they need `place.approve` in both destinations. |
| `/admin/places/<id>` is a 404 | Unknown id, or the place is outside the staff member's `place.edit` scope (both look the same) | Check the id and the staff member's scopes. |
| No Approve/Reject buttons on a place | Staff member has `place.edit` but not `place.approve` there, or the status offers none (`merged`) | Expected; see [roles](./roles.md). |
| "Place … was rejected; re-open it before approving" | Approving a rejected place | Use Re-open, then Approve. |
| A place is missing from the admin list | It is `merged` (hidden unless you filter Status = merged), or in a destination outside your scope | Filter by status `merged`; check scopes. |
| No "Fill from Facebook" / "Refetch from Facebook" button | `FACEBOOK_FETCH_ENABLED` is not exactly `true` (default off) | Set it in `.env` and restart; the Meta app must also be set up (`FACEBOOK_APP_ID/SECRET`). |
| Tags card says "No tags have been set up yet" | `tags` table empty (migration ran, seed didn't) | `npm run db:seed` |
| Save says "One of the tags no longer exists" | A tag was deleted after the form was opened | Reload the page and pick again. |
| Can't change a place's Facebook/Instagram link | Social identifiers are read-only on edit (known gap) | Fix in SQL (`place_identifiers`) or merge with a record that has the right one. |
| Live duplicate check says "unavailable" | `checkDuplicates` threw (DB error) | Saving still works; identifier collisions are checked on save. Check the server log. |
| `PlaceValidationError: lat and lng must be changed together` | Patch had one coordinate | Send both. |
| `InvalidPlaceStateError: … was merged into …` | Editing or approving a merged duplicate | Edit the survivor (`merged_into_id`); the admin page links to it. |
| `PlaceValidationError: Only staff can approve a place on creation` | Guest or system actor passed `approve: true` | Create pending and approve on `/admin/places/<id>`. |
| Sample place edits disappear | `npm run db:seed` re-ran and overwrote content | Edit content through the service, not seeded rows, or stop re-seeding that environment. |
| Audit trail missing for a place | Row was written by the seed script or by hand | Only the service writes audit entries. |

Tests to run after touching this domain:

```bash
cd web && npx vitest run src/lib/places src/lib/data "src/app/admin/(console)/places"   # needs the local Postgres (docker compose)
```
