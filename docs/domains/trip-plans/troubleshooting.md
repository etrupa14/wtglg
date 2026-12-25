# Trip plans — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| "Couldn't reach the server just now…" note on My plans / plan page | The last background sync failed (offline, server error, or rate limit `limited`) | Edits are safe in localStorage `wtglg.v2`; sync retries every 30 s and on reconnect. Check server logs for `syncPlansAction` errors |
| "Plan not found" | Plan made in another browser/device; an old v1 URL (`/plans/<8-char id>`, ids were re-issued as UUIDs on migration); or both site data and the `wtg_guest` cookie were cleared | Open My plans: migrated plans are there under new ids. Across devices, use the share link and "Save to my plans" |
| Plans came back after clearing localStorage | Expected: the server still has them for this guest cookie | — |
| A stop disappeared from a plan after a sync | The place is no longer approved (rejected, hidden, merged) or its destination is inactive; the server drops it | Check the place's status in admin. Merged places are dropped, not redirected (known gap) |
| Share link is long (`/plans/shared?…`) and has no notes | "Share plan" was pressed offline or the sync failed, so there is no token yet | Retry when online; the panel then shows `/p/<token>` |
| `/p/<token>` says "We couldn't find that plan" | Mistyped token, or the plan was deleted by its owner | Look up `plans.share_token` in the database |
| `/p/<token>` says "None of the places in this plan are available right now" | All stops are unapproved or in inactive destinations | Check the places' status |
| Share token changed | The guest cookie was lost; the plan was re-uploaded under a new id and token (`rejected` flow) | Expected; share the new link |
| A plan isn't backed up / has no share token | Guest has 100 plans on the server; new ones are not stored | Delete old plans |
| Legacy shared link says "This plan link is empty" or shows fewer stops | Stops gone, unapproved, inactive destination, slug changed, duplicated, or more than 20 stops | See `web/src/app/plans/shared/page.tsx` (`MAX_STOPS`) |
| "Add" does nothing / place not added | The plan already has 50 stops (`MAX_ITEMS`) | Start another plan or remove stops |
| Route has several buttons | Plans with more than 11 stops are split into parts (9 waypoints per Google Maps link) | Expected: open each part in turn |
| Plan UI flashes empty or "Loading your plans…" on load | Hydration-safe store returns empty on the server; lists wait for the first sync | — |
| Google Maps ignores some stops | More than 9 waypoints in one URL | `routeUrls` should split; check `MAX_WAYPOINTS` and `web/src/lib/maps.test.ts` |
