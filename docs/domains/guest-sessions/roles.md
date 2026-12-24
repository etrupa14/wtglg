# Guest sessions — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (any visitor) | Browse, build plans; later submit places/edits/photos (held for review) | Approved content only, plus their own plans | No login. Identity = device-local id today; planned signed cookie |
| Moderator / Admin | Sign in with staff accounts (better-auth) | Not affected by guest sessions | Staff actions are audited with actor type `staff`, not `guest` |
| System | — | — | Audit actor type `system` |

## Permission gates

Guests have no permissions in `web/src/lib/permissions.ts` (it covers staff only). Guest-owned data will be protected by the planned signed cookie (owner) and unguessable share tokens (viewer). Planned per-guest/IP rate limits and Cloudflare Turnstile apply to community submissions (M6), not to plans.
