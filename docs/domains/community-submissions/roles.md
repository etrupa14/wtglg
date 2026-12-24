# Community submissions — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (anonymous visitor) | _Planned_: submit new places, photos, (maybe) edits and reports | Only approved content; their own submission is not shown publicly until approved | No login; identified by a signed guest cookie (planned M5); rate-limited; must tick the photo rights box; can never approve (`createPlace` refuses `approve` for non-staff) |
| Moderator | Review community submissions in the queue | Proposed data, source (`origin = community`), duplicate candidates | `submission.review` / `place.approve` / `photo.approve`, limited to scoped destinations if any |
| Admin | Same as moderator | Same | — |

## Permission gates

Guests have no permission checks beyond the planned rate limit and guest-cookie ownership; all approval actions require staff `can()` checks (see [moderation roles](../moderation/roles.md)).

## Identity notes

- Today the guest id exists only in the browser (`localStorage`, `web/src/lib/plans/store.ts`). The plan moves it to a long-lived httpOnly signed cookie with a lazily created `guests` row (plan §2 "Guest sessions").
- Audit entries for guest actions use `actor_type = guest`, `actor_id = guests.id`.
