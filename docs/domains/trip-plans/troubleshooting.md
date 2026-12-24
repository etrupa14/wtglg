# Trip plans — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Place page says "Add to plan" though the place is already in a plan, and adding creates a duplicate stop | Plan item saved before the database switch, with a `pl_<slug>` id instead of the place UUID (`isInAnyPlan` compares ids) | In DevTools → Application → Local Storage, inspect `wtglg.v1` → `plans[].items[].placeId`. Fix for the visitor: remove the old stop on the plan page and add it again, or share the plan and "Save to my plans" (copies resolve fresh ids) |
| "Plan not found" | Plan was made in another browser/device, or site data was cleared | Expected until M5 server sync; use a share link to move a plan |
| Plans vanish | Private browsing, cleared site data, or a different origin (host/port) | localStorage is per origin |
| Shared link says "This plan link is empty" | All stops are gone, unapproved, in an inactive destination, or the slug changed | Check the places in the database by destination + slug |
| Shared link shows fewer stops than the original | Some stops no longer resolve, or the plan had more than 50 stops | See `web/src/app/plans/shared/page.tsx` |
| Shared route stops partway | Shared page only links the first route part (max 11 stops) | Open the copied plan, which shows every part |
| Plan UI flashes empty on load | Expected: hydration-safe store returns empty on the server and first render | — |
| Google Maps ignores some stops | More than 9 waypoints in one URL | `routeUrls` should split; check `MAX_WAYPOINTS` and `web/src/lib/maps.test.ts` |
