# Staff access — business rules

**BR-1 Only staff can sign in; there is no public sign-up.**
A sign-in link is emailed only when a `staff_users` row exists for the address and is not disabled. Enforced: `resolveSignInTarget` (`web/src/lib/auth/access.ts`), `disableSignUp: true` (`web/src/lib/auth/server.ts`). Why: visitors are anonymous guests; accounts are out of MVP scope (`docs/plans/mvp-build-plan.md` §1).

**BR-2 Magic link only, no passwords.**
`emailAndPassword: { enabled: false }`; links work once and expire after 15 minutes (`LINK_MINUTES`). Every better-auth endpoint the app doesn't use (email/password, social, password reset, change email, update/delete user, account linking, session listing and revoking, ...) is in `disabledPaths`; only magic-link sign-in and verify, get-session, sign-out, `ok` and `error` remain. Tokens are stored hashed, so a database read doesn't yield a usable link. Enforced: `web/src/lib/auth/server.ts`.

**BR-3 Sign-in responses never reveal who is staff.**
The form always answers "If that address belongs to the team, a sign-in link is on its way." for any well-formed email, including when a rate limit is hit; the HTTP endpoint answers `{ status: true }` for any address; errors are logged (error code only), not shown; the email is sent un-awaited so timing doesn't differ. Enforced: `web/src/app/admin/sign-in/actions.ts`, `web/src/lib/auth/server.ts`. Tested: `access.test.ts` ("gives the same answer to the HTTP endpoint for staff and non-staff").

**BR-4 Emails are matched case-insensitively.**
Emails are trimmed and lowercased before lookup and storage (`normalizeEmail`, `emailSchema`).

**BR-5 Disabled staff can't sign in — even with a link already issued.**
No link is sent (BR-1) and the session `create.before` hook refuses a session for a missing or disabled user. Enforced: `web/src/lib/auth/server.ts`. Tested: "refuses a session for staff disabled after the link was issued".

**BR-6 Disabling ends all of the member's sessions immediately.**
`setDisabled` deletes their `staff_sessions` rows in the same transaction. In addition, `getStaff` only returns `active` staff, so a stale cookie gets nothing. Enforced: `web/src/lib/auth/staff-admin.ts`, `web/src/lib/auth/session.ts`.

**BR-7 Re-enabling restores the previous lifecycle state.**
`active` if the member has verified their email (signed in at least once), otherwise `invited`. Enforced: `setDisabled`.

**BR-8 Invited staff become active on their first successful sign-in.**
Session `create.after` hook flips `invited → active`; better-auth sets `email_verified`. Enforced: `web/src/lib/auth/server.ts`.

**BR-9 Bootstrap admin.**
If `ADMIN_EMAIL` requests a link, no row exists for it, and **no admin exists yet**, the row is created as an active admin (name "Admin") and `staff.bootstrap` is audited with actor `system`. Once any admin exists, `ADMIN_EMAIL` has no special power. Runs in a transaction with `ON CONFLICT DO NOTHING` so concurrent first requests don't create two rows. Enforced: `resolveSignInTarget`.

**BR-10 Only admins manage staff, destinations and categories.**
`staff.manage`, `destination.manage`, `category.manage` are admin-only in `RULES`. Staff management functions re-check `can(actor, "staff.manage")` themselves, so they are safe to call from any future caller. Enforced: `web/src/lib/permissions.ts`, `web/src/lib/auth/staff-admin.ts`.

**BR-11 An admin can't change their own role or disable themselves.**
Prevents locking yourself out by accident. The Staff page hides those controls on your own row; the service refuses anyway ("You can't change your own role." / "You can't disable your own account."). Enforced: `changeRole`, `setDisabled`, `staff/page.tsx`.

**BR-11a There is always at least one active admin.**
`changeRole` and `setDisabled` first lock every admin row (in id order, so concurrent changes queue instead of deadlocking), then refuse a demotion or disable that would leave no active admin: "There must be at least one active admin." Two admins demoting each other at the same moment serialise, and the second change is refused. Enforced: `lockActiveAdmins` in `web/src/lib/auth/staff-admin.ts`. Tested in `access.test.ts`.

**BR-12 One email, one staff member.**
`staff_users.email` is unique; a duplicate invite returns "That email is already on the team." on the email field. Enforced: unique constraint + `onConflictDoNothing` in `inviteStaff`.

**BR-13 Only active staff can do anything.**
`can()` returns false for `invited` and `disabled`, admins included. Enforced: `web/src/lib/permissions.ts`.

**BR-14 Empty scopes = all destinations; scoped checks fail closed.**
A moderator with no `staff_scopes` rows may act on every destination; with rows, only those destinations, and a scoped check that doesn't name a `destinationId` is **denied**. Menus and list pages ask `canAnywhere()` / `requireCanAnywhere()` ("allowed in at least one destination") and must filter their rows by scope; never use `canAnywhere` to authorise a change to one record. Admins ignore scopes. Why: moderators cover everything at launch, but limiting them later should need only data + UI, not call-site changes (`docs/plans/mvp-build-plan.md` §2 "Moderator scopes").

**BR-15 Every server entry point re-checks on the server, and so does every service.**
`proxy.ts` only checks that a session cookie exists. Pages and actions must call `requireStaff()` / `requireCan()` (or `requireCanAnywhere()` on list pages); unauthorised staff get 404. Role and status are re-read from the DB per request. The domain services take the `StaffActor` and check `can()` again for the record's destination before changing anything: the place service throws `PlacePermissionError` (`web/src/lib/places/service.ts`), the photo services throw `PhotoIntakeError("forbidden")` (`web/src/lib/photos/intake.ts`, `admin.ts`), submission review throws `SubmissionForbiddenError` (`web/src/lib/submissions/review.ts`). A caller that forgets its own check still can't act outside the staff member's scope.

**BR-16 Team changes are audited.**
Audit actions (`audit_log.action`, `entity_type = "staff"`, `entity_id` = staff user id):

| Action | Actor | before → after |
|---|---|---|
| `staff.bootstrap` | system | — → `{ email, role: "admin" }` |
| `staff.invite` | staff (admin) | — → `{ email, name, role }` |
| `staff.role_change` | staff (admin) | `{ role }` → `{ role }` |
| `staff.disable` | staff (admin) | `{ status }` → `{ status: "disabled" }` |
| `staff.enable` | staff (admin) | `{ status: "disabled" }` → `{ status: "active" \| "invited" }` |

Sign-in and sign-out are not audited. No-op changes (same role, same status) write nothing.

**BR-17 Sign-in requests are rate-limited per client IP and per email.**
The sign-in form allows 10 requests per 10 minutes per client IP (the first `X-Forwarded-For` value, which Caddy sets and overwrites) and 5 link requests per hour per normalised email (invites count too). Over either limit nothing is sent and the answer is the same as always. Enforced: `signInIpAllowed` and `requestSignInLink` in `web/src/lib/auth/link.ts`, `createRateLimiter` / `clientIp` in `web/src/lib/rate-limit.ts`.

**BR-18 Production refuses a weak auth configuration.**
In production (not during `next build`), loading the auth module throws `Insecure auth configuration: ...` when `BETTER_AUTH_SECRET` is shorter than 32 characters or a known placeholder (`change-me`, `dev-only-secret`, `ci-only-secret`), or `BETTER_AUTH_URL` does not start with `https://`. A `http://localhost` or `http://127.0.0.1` URL marks a local or CI run of the production build: then http and the placeholder secrets are allowed, but a short secret still fails. Enforced: `assertAuthConfig` in `web/src/lib/auth/config.ts`. Tested: `config.test.ts`.

**BR-18a Direct calls to the auth API are rate-limited per client IP (production).**
better-auth's own `rateLimit` covers HTTP requests to `/api/auth/*`: 60 per minute overall, `/sign-in/magic-link` 5 per 10 minutes and `/magic-link/verify` (clicking a link) 20 per 10 minutes, keyed on the first `X-Forwarded-For` value. Over the limit better-auth answers 429. It is on only when `NODE_ENV=production` (better-auth's default), in memory. The sign-in form calls better-auth from the server, not over HTTP, so it is governed by the app's own limits (BR-17). Enforced: `rateLimit.customRules` in `web/src/lib/auth/server.ts`.

**BR-19 Logs never carry email addresses from errors.**
Sign-in, invite and SMTP failures are logged with `errorCode(err)` (the error's `code`, e.g. `ECONNECTION`, or its name), never the message. Enforced: `web/src/lib/log.ts` and its callers.

## Edge cases

- **Rate limits are per process, in memory.** They reset on restart and are not shared between instances. Memory is bounded (at most 5000 tracked keys per limiter; least recently used dropped first). The per-email limit also counts invite emails: inviting someone and then asking for links quickly can hit it.
- **Client IP without Caddy:** when no `X-Forwarded-For` is present (local dev, CI) every request shares the `"unknown"` bucket. Behind Caddy the header is always set by Caddy, so clients can't choose their bucket.
- **Two layers of limits.** The app's IP and email limits (BR-17) guard the form. `POST /api/auth/sign-in/magic-link` is still enabled (better-auth needs it) and goes straight to better-auth, so those don't apply there; instead better-auth's `rateLimit` allows 5 per 10 minutes per IP in production (BR-18a). There is no per-email limit on the raw endpoint. The access rule and the identical response still apply.
- **Auth rate limits are off in development and tests** (better-auth enables them only in production), so local testing isn't throttled at the HTTP layer.
- **Invite email failures are shown.** The invite awaits the send (`awaitingDelivery`); if SMTP fails the admin sees "Invited x, but the email could not be sent. Ask them to request a link on the sign-in page." and the log records only the error code.
- **Demoting or disabling another admin is allowed** as long as at least one other active admin remains (BR-11a).
- **Removing staff** isn't offered; disable instead. Deleting a `staff_users` row cascades sessions/accounts/scopes and nulls `invited_by_id`, `created_by_id`, `reviewed_by_id` etc.
- **Unverified bootstrap admin**: the bootstrap row is created `active` with `email_verified = false`; it becomes verified on the first click.
- **`?error=` on the sign-in page** (expired, reused or invalid link) shows one generic message: "That sign-in link didn't work. Request a new one below."
- **Already signed in** visitors to `/admin/sign-in` are redirected to `/admin` (→ `/admin/places`).
- **Session lifetime** is better-auth's default (not overridden in `server.ts`).

## Open questions

- Should sign-in/sign-out be audited?
- Do we want a shared rate limit (Postgres or Redis) before running more than one web instance?
- Scope assignment UI and rules (who can assign, what a scoped moderator sees in the queue) — deferred ("per-city moderators", Later in the build plan).
