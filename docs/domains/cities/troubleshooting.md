# Cities (destinations) — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Destination missing from the picker / `/<slug>` 404s | Inactive, or no approved place yet | `select is_active, (select count(*) from places p where p.destination_id = d.id and p.status = 'approved') from destinations d where slug = '…'` |
| Just activated, still not visible | No approved place yet (BR-1), or the change was made by SQL/seed, which doesn't expire the cache | Check approved places; for SQL changes wait for the `cacheLife("minutes")` window or restart |
| "That slug is already used by another destination." | Unique slug | Pick another slug |
| Old links to a destination broke | Slug was changed | Change it back; no redirect exists |
| "That slug is reserved for a page of the site." | The slug is in `RESERVED_DESTINATION_SLUGS` | Choose another slug |
| Destination page unreachable though active with places | Slug collides with a top-level route that is missing from `RESERVED_DESTINATION_SLUGS` (or was set by SQL) | Rename the slug; add the route name to the reserved list |
| Admin edits to sample destinations reverted | `npm run db:seed` re-ran | Seed overwrites sample destinations by slug |
| Moderator gets 404 on `/admin/destinations` | Expected: admin-only | — |
| Category renamed in admin, the shared-plan page shows the old name | That page labels stops from the static list in `web/src/lib/categories.ts` | Update the static list too (and redeploy) |

Tests:

```bash
cd web && npx vitest run src/app/admin/_lib/schemas.test.ts src/lib/permissions.test.ts   # pure
cd web && npx vitest run src/lib/data                                                     # needs local Postgres
```
