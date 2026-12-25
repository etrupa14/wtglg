# Guest sessions — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (any visitor) | Browse; build and share plans; suggest places, suggest edits, report problems, upload photos (all held for review) | Approved content only, plus their own plans | No login. Identity = the `wtg_guest` cookie, created on the first attributed write. Rate-limited per guest and per IP |
| Moderator / Admin | Sign in with staff accounts (better-auth) | Guest-made submissions and photos in the review queue, attributed as "a visitor" | Never see a guest's identity or plans; staff actions are audited with actor type `staff`, not `guest` |
| System | — | — | Audit actor type `system` |

## Permission gates

Guests have no permissions in `web/src/lib/permissions.ts` (it covers staff only). Guest-owned data is protected by the httpOnly cookie (owner: plan writes and deletes, photo upload confirmation) and unguessable share tokens (viewer). Abuse controls are rate limits per guest and per IP plus a honeypot on the suggest forms; there is no CAPTCHA (Cloudflare Turnstile is not implemented).
