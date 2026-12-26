# Staff access

> Who can get into the admin screens and what they may do there. Visitors never log in; only staff (the admin and the moderators the admin appoints) sign in, with a one-time email link and no passwords. One permission function, `can()`, decides every staff action, and every change to the team is written to the audit log.

## Status

| Ticket | Description | Status |
|---|---|---|
| M1 | Magic-link sign-in, bootstrap admin, invites, role change, disable/re-enable, `can()` with empty scopes, admin shell | ✅ Live |
| M1 | Destination scopes for moderators (`staff_scopes` table + scope check in `can()`) | 🚩 Prepared, no rows and no UI yet |
| _(no ticket)_ | UI to assign destination scopes to a moderator | 📋 Planned ("per-city moderators", Later) |
| _(no ticket)_ | Sign-in hardening: per-IP and per-email rate limits, disabled unused better-auth endpoints, hashed link tokens, production auth-config fail-fast, last-active-admin protection, `can()` fails closed for scoped moderators | ✅ Live (tested) |
| _(no ticket)_ | better-auth rate limits on the raw auth API: `/sign-in/magic-link` 5 per 10 min, `/magic-link/verify` 20 per 10 min, per IP, production only | ✅ Live |
| _(no ticket)_ | Permission checks inside the domain services (places, photos, submissions take a `StaffActor` and call `can()`) | ✅ Live (tested) |
| _(no ticket)_ | "Continue with Google" (`lib/auth/google.ts`): signs in people who already have a staff row, matched on an email Google verified; never creates one, keeps no Google tokens | ✅ Built 2026-12-27, needs keys |
| _(no ticket)_ | Invite from suggestions: Staff → "People who suggest places", or the button on a suggestion (admins only). Links the guests with that email (`guests.staff_id`) and makes their approved suggestions their places (`lib/guests/suggesters.ts`) | ✅ Built 2026-12-27 |
| _(no ticket)_ | Shared (multi-instance) sign-in rate limit | ❌ Not implemented |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | better-auth server + `/api/auth/*` route, `/admin/sign-in` page, admin shell and Staff screen, `proxy.ts` gate, `can()` |
| Postgres | `staff_users`, `staff_sessions`, `staff_accounts`, `auth_verifications`, `staff_scopes`, `audit_log` |
| SMTP | Mailpit locally, Amazon SES SMTP in production — delivers sign-in and invite links |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — sign-in, invite, disable, request gating
- [Roles](./roles.md) — admin vs moderator vs visitor, action matrix
- [Business rules](./business-rules.md) — rules, edge cases, decisions
- [Configuration](./configuration.md) — env vars and constants
- [Troubleshooting](./troubleshooting.md) — "I didn't get the email" and friends

## Related domains

- [moderation](../moderation/README.md) — moderators act through `can()` (`place.approve`, `photo.approve`, `submission.review`)
- [cities](../cities/README.md) — destinations are admin-only (`destination.manage`) and are what staff scopes point at
- [places](../places/README.md) — `place.edit`, `place.approve`; places record `created_by_id` (a staff user)
- [photos](../photos/README.md) — `photo.approve`, `place.edit` for staff uploads
- [community-submissions](../community-submissions/README.md) — `submission.review`
- [source-ingestion](../source-ingestion/README.md) — planned imports (M7) are staff-only
