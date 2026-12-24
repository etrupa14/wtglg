# Places — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Approved place does not show publicly | Destination `is_active = false`, or the cache was not expired | `select status, destination_id from places where slug = '…'`; check `destinations.is_active`. Direct SQL edits bypass `revalidatePublicData`, so wait for `cacheLife("minutes")` or restart the server. |
| Old link to a place 404s after a rename or merge | No route reads `slug_redirects` yet (known gap) | `select * from slug_redirects where old_slug = '…'` confirms the redirect exists; it just isn't served. |
| `DuplicateIdentifierError: phone "+63…" already belongs to "X"` | Another place (or the survivor of a merge) owns that identifier | It is probably the same place: merge, or fix the phone on the other record. The error carries `existing.id/slug/destinationId`. |
| Raw `duplicate key value violates unique constraint "places_destination_slug_key"` | Two creates/renames with the same name raced (slug check is not locked) | Retry the request; the second attempt gets `-2`. |
| `PlaceValidationError: lat and lng must be changed together` | Patch had one coordinate | Send both. |
| `InvalidPlaceStateError: … was merged into …` | Editing or approving a merged duplicate | Edit the survivor (`merged_into_id`). |
| `PlaceValidationError: Only staff can approve a place on creation` | Guest or system actor passed `approve: true` | Create pending and approve via the queue. |
| Sample place edits disappear | `npm run db:seed` re-ran and overwrote content | Edit content through the service, not seeded rows, or stop re-seeding that environment. |
| Audit trail missing for a place | Row was written by the seed script or by hand | Only the service writes audit entries. |

Tests to run after touching this domain:

```bash
cd web && npx vitest run src/lib/places src/lib/data   # needs the local Postgres (docker compose)
```
