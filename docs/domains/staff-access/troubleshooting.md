# Staff access — troubleshooting

## "I asked for a link but no email arrived"

The form gives the same answer whatever happened, so check the server side:

1. **Local:** open Mailpit at http://localhost:8025 — every email the app sends lands there (service `mail` in `compose.yaml`; `SMTP_HOST=localhost`, `SMTP_PORT=1025`).
2. **Is the address staff?** It needs a `staff_users` row (stored lowercase) whose `status` is not `disabled`. Unknown and disabled addresses are silently skipped.
3. **First admin?** The address must equal `ADMIN_EMAIL` **and** no `role = 'admin'` row may exist. Once an admin exists, invite others from `/admin/staff`.
4. **Rate-limited?** More than 5 requests for the same email within an hour, or more than 10 from the same IP within 10 minutes, are dropped silently. Wait (or restart the dev server — the limits are in memory). Locally all requests share one IP bucket (no Caddy, no `X-Forwarded-For`).
5. **Server log:** look for `[auth] failed to send sign-in email:` (SMTP error) or `[auth] sign-in request failed:` (error before sending), followed by an error code such as `ECONNECTION` or `EAUTH` (messages are not logged). `SMTP_HOST is not set.` / `MAIL_FROM is not set.` mean missing env (logged as `Error`).
6. **Production:** mail goes through Amazon SES SMTP (`deploy/.env.example`). Check the SES identity for `MAIL_FROM` is verified, the account is out of the SES sandbox (or the recipient is verified), the SMTP credentials are SES SMTP credentials (not IAM access keys), and port 587 egress is allowed.

## "The link says it didn't work"

The sign-in page shows "That sign-in link didn't work" when better-auth redirects with `?error=`:
- link older than 15 minutes, or already used (links work once);
- `BETTER_AUTH_URL` doesn't match the host the link was opened on (origin check);
- the member was disabled after the link was sent (no session is created).

Request a new link.

## "Invite said the email could not be sent"

Invites await the send, so an SMTP failure shows "Invited x, but the email could not be sent." and logs `[staff] invite email failed:` with the error code. The member is still invited: fix SMTP, then ask them to request a link on `/admin/sign-in` — invited staff can sign in that way and still get activated. If the invite said they'll get an email but nothing arrived, the per-email limit (5 per hour) may have dropped it, or the mail is stuck downstream (SES sandbox, spam).

## "429 Too Many Requests" from `/api/auth/...`

Production only: better-auth limits direct calls per client IP — `/sign-in/magic-link` 5 per 10 minutes, `/magic-link/verify` 20 per 10 minutes, everything else 60 per minute (`rateLimit` in `web/src/lib/auth/server.ts`). A team sharing one office IP that clicks many links can hit the verify limit; wait 10 minutes. The limits are in memory, so a restart clears them. The sign-in form is not affected (it has its own silent limits).

## "The server won't start: Insecure auth configuration"

Production refuses a `BETTER_AUTH_SECRET` under 32 characters or equal to a placeholder, and a `BETTER_AUTH_URL` that isn't `https://` (except `http://localhost` / `http://127.0.0.1`). Set real values in `/opt/wtglg/.env` and redeploy.

## "There must be at least one active admin."

You tried to demote or disable the only remaining active admin. Promote or enable another admin first.

## "A scoped moderator gets 404 or `forbidden`"

Scoped checks fail closed: an action on a record outside the moderator's `staff_scopes`, or a check that doesn't pass a `destinationId`, is denied. List pages use `requireCanAnywhere`; actions on one record must pass that record's destination. The services check again: "You can't do that in this destination." (places), "You can't moderate photos for this destination." (photos) or a forbidden error from the queue mean the service refused, even if the page let the action through.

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

-- pending magic-link tokens (identifier is the hashed token, not a usable link)
select identifier, expires_at from auth_verifications order by created_at desc limit 20;
```

## Tests

- `web/src/lib/permissions.test.ts` — pure, no DB: `cd web && npx vitest run src/lib/permissions.test.ts`. Covers fail-closed scoped checks and `canAnywhere`.
- `web/src/lib/auth/config.test.ts`, `web/src/lib/rate-limit.test.ts`, `web/src/lib/log.test.ts` — pure: production auth-config check, limiter windows and memory bound, error codes.
- `web/src/lib/auth/access.test.ts` — needs the local Postgres (uses the real better-auth handler, mocks `sendMail`); covers enumeration-safety, invited/disabled flows, case-insensitivity, bootstrap, staff management and last-active-admin protection.
