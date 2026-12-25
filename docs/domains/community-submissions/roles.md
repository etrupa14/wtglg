# Community submissions — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (anonymous visitor) | Suggest new places (`/suggest`), suggest edits and report problems on approved places (`/suggest/edit`); add photos (photos domain) | Only approved content; their suggestion is not shown publicly until approved, and there is no list of their own suggestions | No login; identified by the `wtg_guest` cookie (created on first submit); 5 submissions/day per guest, 20/day per IP; can never approve (`createPlace` refuses `approve` for non-staff) |
| Moderator | Review community submissions in `/admin/queue` | Submitted data, origin, duplicate candidates, the place as it is now | `submission.review`, limited to scoped destinations if any; the place changes behind a decision also need `place.edit` / `place.approve` (checked inside the place service) |
| Admin | Same as moderator, everywhere | Same | — |

## Permission gates

Guests have no permission checks beyond the limits, the honeypot and the guest cookie; all decisions require staff `can()` checks (see [moderation roles](../moderation/roles.md)).

## Identity notes

- The guest id lives in the httpOnly `wtg_guest` cookie (v4 UUID, one year). `ensureGuest()` creates the `guests` row and cookie on the first submit; `getGuestId()` only reads it. See [guest-sessions](../guest-sessions/README.md).
- Audit entries for guest submissions use `actor_type = guest`, `actor_id = guests.id`; staff decisions use `actor_type = staff`.
- The client IP is used only for the in-process per-IP limit; it is not stored.
