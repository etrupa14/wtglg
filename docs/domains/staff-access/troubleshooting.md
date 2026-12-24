# Staff access — troubleshooting

## "I asked for a link but no email arrived"

The form gives the same answer whatever happened, so check the server side:

1. **Local:** open Mailpit at http://localhost:8025 — every email the app sends lands there (service `mail` in `compose.yaml`; `SMTP_HOST=localhost`, `SMTP_PORT=1025`).
2. **Is the address staff?** It needs a `staff_users` row (stored lowercase) whose `status` is not `disabled`. Unknown and disabled addresses are silently skipped.
3. **First admin?** The address must equal `ADMIN_EMAIL` **and** no `role = 'admin'` row may exist. Once an admin exists, invite others from `/admin/staff`.
4. **Throttled?** More than 3 requests for the same email within 60 s are dropped silently. Wait a minute (or restart the dev server — the throttle is in memory).
5. **Server log:** look for `[auth] failed to send sign-in email:` (SMTP error) or `[auth] sign-in request failed:` (error before sending). `SMTP_HOST is not set.` / `MAIL_FROM is not set.` mean missing env.
6. **Production:** mail goes through Amazon SES SMTP (`deploy/.env.example`). Check the SES identity for `MAIL_FROM` is verified, the account is out of the SES sandbox (or the recipient is verified), the SMTP credentials are SES SMTP credentials (not IAM access keys), and port 587 egress is allowed.

## "The link says it didn't work"

The sign-in page shows "That sign-in link didn't work" when better-auth redirects with `?error=`:
- link older than 15 minutes, or already used (links work once);
- `BETTER_AUTH_URL` doesn't match the host the link was opened on (origin check);
- the member was disabled after the link was sent (no session is created).

Request a new link.

## "Invite said they'll get an email, but they didn't"

SMTP errors during an invite are logged but don't change the admin's success message (the send is fire-and-forget). Check the log / Mailpit, then ask the invitee to request a link on `/admin/sign-in` — invited staff can sign in that way and still get activated.

## "I'm signed in but get a 404"

The page needs an action your role lacks (e.g. moderators on `/admin/staff`, `/admin/destinations`, `/admin/categories`). 404 is deliberate (`requireCan`).

## "I'm bounced back to sign-in"

- No session cookie → `proxy.ts` redirects.
- Cookie present but session invalid/expired, or your status is not `active` (disabled) → `requireStaff()` redirects.

## "A disabled moderator is still signed in"

Shouldn't happen: `setDisabled` deletes their sessions and `getStaff` ignores non-active staff. If you changed `status` directly in SQL, also delete their `staff_sessions` rows (the next request is refused anyway because status is re-read).

## Useful queries

```sql
-- team and lifecycle state
select email, role, status, email_verified, invited_by_id from staff_users order by created_at;

-- recent team changes
select created_at, actor_type, actor_id, action, entity_id, before, after
from audit_log where entity_type = 'staff' order by created_at desc limit 50;

-- pending magic-link tokens
select identifier, expires_at from auth_verifications order by created_at desc limit 20;
```

## Tests

- `web/src/lib/permissions.test.ts` — pure, no DB: `cd web && npx vitest run src/lib/permissions.test.ts`.
- `web/src/lib/auth/access.test.ts` — needs the local Postgres (uses the real better-auth handler, mocks `sendMail`); covers enumeration-safety, invited/disabled flows, case-insensitivity, bootstrap and staff management.
