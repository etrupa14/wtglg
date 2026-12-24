# Staff access — business rules

**BR-1 Only staff can sign in; there is no public sign-up.**
A sign-in link is emailed only when a `staff_users` row exists for the address and is not disabled. Enforced: `resolveSignInTarget` (`web/src/lib/auth/access.ts`), `disableSignUp: true` (`web/src/lib/auth/server.ts`). Why: visitors are anonymous guests; accounts are out of MVP scope (`docs/plans/mvp-build-plan.md` §1).

**BR-2 Magic link only, no passwords.**
`emailAndPassword: { enabled: false }`; links work once and expire after 15 minutes (`LINK_MINUTES`). Enforced: `web/src/lib/auth/server.ts`.

**BR-3 Sign-in responses never reveal who is staff.**
The form always answers "If that address belongs to the team, a sign-in link is on its way." for any well-formed email; the HTTP endpoint answers `{ status: true }` for any address; errors are logged, not shown; the email is sent un-awaited so timing doesn't differ. Enforced: `web/src/app/admin/sign-in/actions.ts`, `web/src/lib/auth/server.ts`. Tested: `access.test.ts` ("gives the same answer to the HTTP endpoint for staff and non-staff").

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
Prevents locking the last admin out by accident. The Staff page hides those controls on your own row; the service refuses anyway ("You can't change your own role." / "You can't disable your own account."). Enforced: `changeRole`, `setDisabled`, `staff/page.tsx`.

**BR-12 One email, one staff member.**
`staff_users.email` is unique; a duplicate invite returns "That email is already on the team." on the email field. Enforced: unique constraint + `onConflictDoNothing` in `inviteStaff`.

**BR-13 Only active staff can do anything.**
`can()` returns false for `invited` and `disabled`, admins included. Enforced: `web/src/lib/permissions.ts`.

**BR-14 Empty scopes = all destinations.**
A moderator with no `staff_scopes` rows may act on every destination; with rows, only those destinations (when the call passes a `destinationId`). Admins ignore scopes. Why: moderators cover everything at launch, but limiting them later should need only data + UI, not call-site changes (`docs/plans/mvp-build-plan.md` §2 "Moderator scopes").

**BR-15 Every server entry point re-checks on the server.**
`proxy.ts` only checks that a session cookie exists. Pages and actions must call `requireStaff()` / `requireCan()`; unauthorised staff get 404. Role and status are re-read from the DB per request.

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

**BR-17 Sign-in requests are throttled per email.**
At most 3 link requests per email per 60 seconds; excess requests are dropped silently (same response). Enforced: `web/src/lib/auth/link.ts`.

## Edge cases

- **Throttle is per process, in memory.** It resets on restart and is not shared between instances or serverless workers. It also counts invite emails: inviting someone and then re-inviting/asking for links quickly can hit the limit. It only protects one inbox from flooding; it is not an IP rate limit.
- **Invite email failures are mostly invisible.** The invite action shows "the email could not be sent" only if `requestSignInLink` throws. Because `sendMail` runs un-awaited inside `sendMagicLink`, SMTP failures are logged (`[auth] failed to send sign-in email`) but the admin still sees "They'll get an email". The invitee can request a new link on the sign-in page.
- **Demoting another admin is allowed** (only self-changes are blocked), so there is always at least the acting admin left. There is no "last admin" check beyond that.
- **Removing staff** isn't offered; disable instead. Deleting a `staff_users` row cascades sessions/accounts/scopes and nulls `invited_by_id`, `created_by_id`, `reviewed_by_id` etc.
- **Unverified bootstrap admin**: the bootstrap row is created `active` with `email_verified = false`; it becomes verified on the first click.
- **`?error=` on the sign-in page** (expired, reused or invalid link) shows one generic message: "That sign-in link didn't work. Request a new one below."
- **Already signed in** visitors to `/admin/sign-in` are redirected to `/admin` (→ `/admin/queue`).
- **Session lifetime** is better-auth's default (not overridden in `server.ts`).

## Open questions

- Should sign-in/sign-out be audited?
- Do we want a shared throttle (Postgres or Redis) before running more than one web instance?
- Scope assignment UI and rules (who can assign, what a scoped moderator sees in the queue) — deferred ("per-city moderators", Later in the build plan).
