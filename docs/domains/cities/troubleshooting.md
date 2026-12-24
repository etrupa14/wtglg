# Cities (destinations) — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Destination missing from the picker / `/<slug>` 404s | Inactive, or no approved place yet | `select is_active, (select count(*) from places p where p.destination_id = d.id and p.status = 'approved') from destinations d where slug = '…'` |
| Just activated, still not visible (or just hidden, still visible) | Admin action does not expire public cache tags | Wait for the `cacheLife("minutes")` window, or approve/edit a place there (that expires `places` + `destination:<slug>`), or restart the app |
| "That slug is already used by another destination." | Unique slug | Pick another slug |
| Old links to a destination broke | Slug was changed | Change it back; no redirect exists |
| Destination page unreachable though active with places | Slug collides with a static route (`admin`, `near`, `plans`, `api`) | Rename the slug |
| Admin edits to sample destinations reverted | `npm run db:seed` re-ran | Seed overwrites sample destinations by slug |
| Moderator gets 404 on `/admin/destinations` | Expected: admin-only | — |
| Category renamed in admin, visitors see the old name | Visitor labels come from `web/src/lib/categories.ts` and an hours-long cache | Update the static list too (and redeploy) until categories are read from the DB everywhere |

Tests:

```bash
cd web && npx vitest run src/app/admin/_lib/schemas.test.ts src/lib/permissions.test.ts   # pure
cd web && npx vitest run src/lib/data                                                     # needs local Postgres
```
