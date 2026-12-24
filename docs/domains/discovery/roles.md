# Discovery — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (any visitor) | All public routes, no login | Active destinations with approved places; approved places and approved photos only; Navigate; Add to plan (stored in this browser) | Never sees pending, rejected, hidden or merged places, or pending/rejected photos. Inactive destinations 404. |
| Moderator / Admin | Same public view | Exactly what guests see — no preview of pending content on public pages | Staff review content in the admin console (queue in M6). |

## Permission gates

None on public routes; visibility is enforced in the queries (`queryPublicPlaces`, `listDestinations`, `getDestination` in `web/src/lib/data/index.ts`), not by role. `web/src/proxy.ts` only matches `/admin/*`.

## Privacy

- Near me reads the location in the browser only; it is never sent to the server.
- Plans live in `localStorage` until guest sessions (M5) move them server-side.
