# Discovery — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Home shows no destinations | Empty DB, every destination inactive, or no approved places; or the build prerendered without DB and the cache hasn't refreshed | `npm run db:seed` locally; check `destinations.is_active` and approved places; wait for the `minutes` window or restart |
| Build log: `[data] database unavailable during build, prerendering without data: …` | Expected in the Docker image build (no `DATABASE_URL`) or with a DB that is down/slow (>8 s) | Harmless: pages fill in at runtime. If you expected data, check the DB reached from the build. |
| Build error about empty `generateStaticParams` | A new dynamic route returns `[]` | Use the placeholder pattern (`PLACEHOLDER_PARAM`) and `notFound()` on it |
| Runtime 500 on public pages | DB unreachable at runtime (the build fallback is intentionally off) | Check `DATABASE_URL` and the Postgres container; `/api/health` answers `{"ok":false}` with 503 when the database is down (details only in the server log) |
| Place approved but page 404s / missing from list | Destination inactive, or the change bypassed the service (SQL, seed) so the cache was not expired | Approve through the service; or wait for cache expiry |
| Destination activated/hidden in admin but public site unchanged | Change made outside the admin action (SQL, seed), so no tag was expired | Wait for `cacheLife("minutes")` or restart; make changes through the admin |
| Category renamed, filter chip still shows old name | Renamed by SQL/seed (the admin action expires `categories`) | Restart, or expire the tag |
| Old link to a renamed/merged place 404s | No `slug_redirects` row for that destination + old slug, or the target place is not published / its destination inactive | `select * from slug_redirects where old_slug = '…'`; check the target's status |
| Near me says "We couldn't get your location" | Permission denied, no geolocation, timeout (10 s), or not HTTPS | Allow location; use HTTPS or localhost |
| Near me "Nothing within 60 km yet" | No approved places within 60 km | Expected |
| Photos broken in production | `PHOTO_PUBLIC_BASE_URL` missing/wrong, or variants not processed | Check the env var name is set; absolute (sample) URLs bypass it |
| Filter chip missing for a category | No place in this destination has that category (chips are only for categories present) | Expected |

Tests:

```bash
cd web && npx vitest run src/lib/data src/lib/maps.test.ts   # data tests need local Postgres
cd web && npx playwright test e2e/visitor.spec.ts            # needs a seeded DB and the app running
```
