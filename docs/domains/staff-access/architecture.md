# Staff access — architecture

```mermaid
flowchart LR
  subgraph Browser
    SIF[SignInForm<br/>/admin/sign-in]
    ADM[Admin pages<br/>/admin/*]
  end
  subgraph "web (Next.js)"
    PX[proxy.ts<br/>cookie gate]
    SIA[sign-in/actions.ts<br/>requestSignIn]
    LNK[lib/auth/link.ts<br/>throttle + signInMagicLink]
    BA[lib/auth/server.ts<br/>better-auth + magicLink plugin]
    ACC[lib/auth/access.ts<br/>resolveSignInTarget]
    EM[lib/auth/emails.ts]
    MAIL[lib/mail.ts<br/>nodemailer]
    API[/api/auth/[...all]/]
    SES[lib/auth/session.ts<br/>getStaff / requireStaff / requireCan]
    CAN[lib/permissions.ts<br/>can()]
    SA[lib/auth/staff-admin.ts<br/>invite / changeRole / setDisabled]
    STA[staff/actions.ts]
    AUD[lib/audit.ts]
  end
  DB[(Postgres<br/>staff_users, staff_sessions,<br/>auth_verifications, staff_scopes,<br/>audit_log)]
  SMTP[[SMTP<br/>Mailpit / SES]]

  SIF --> SIA --> LNK --> BA
  BA -- sendMagicLink --> ACC --> DB
  BA --> EM --> MAIL --> SMTP
  ADM --> PX --> SES
  API --> BA
  SES --> BA
  SES --> DB
  SES --> CAN
  STA --> SES
  STA --> SA --> CAN
  SA --> AUD --> DB
  STA --> LNK
  ACC --> AUD
```

## web — auth core

| Component | Path | Responsibility |
|---|---|---|
| better-auth instance | `web/src/lib/auth/server.ts` | Magic-link-only auth (`emailAndPassword` disabled, `disableSignUp: true`), 15-minute links, `sendMagicLink` applies the access rule, session `create.before` hook refuses disabled/missing staff, `create.after` hook activates invited staff. `nextCookies()` plugin last |
| Access rule | `web/src/lib/auth/access.ts` | `normalizeEmail`, `resolveSignInTarget` — who may receive a link; bootstraps the first admin from `ADMIN_EMAIL` |
| Link request | `web/src/lib/auth/link.ts` | `requestSignInLink` — silent per-email throttle (3 per 60 s, in-process `Map`), then `auth.api.signInMagicLink` with `callbackURL: "/admin"`, `errorCallbackURL: "/admin/sign-in"` |
| Emails | `web/src/lib/auth/emails.ts` | `signInEmail` — "Your wtglg sign-in link" vs "You're invited to the wtglg team" wording; HTML-escaped |
| Session helpers | `web/src/lib/auth/session.ts` | `loadStaff` (fresh DB read incl. scopes), `getStaff` (React `cache`, active only), `requireStaff` (redirect to sign-in), `requireCan` (404 if not allowed) |
| Staff management | `web/src/lib/auth/staff-admin.ts` | `inviteStaff`, `changeRole`, `setDisabled` — each re-checks `staff.manage`, runs in a transaction, writes audit |
| Browser client | `web/src/lib/auth/client.ts` | `authClient` (better-auth React + magicLinkClient) for client components; sign-in itself goes through a server action |
| Permissions | `web/src/lib/permissions.ts` | Pure `can(staff, action, { destinationId })`, `Action` union, `RULES` table |
| Auth HTTP route | `web/src/app/api/auth/[...all]/route.ts` | `toNextJsHandler(auth)` — magic-link verify, sign-out, session endpoints |
| Proxy (middleware) | `web/src/proxy.ts` | Optimistic gate on `/admin/:path*`: no session cookie → redirect to `/admin/sign-in`. Does not validate the session |
| Mail transport | `web/src/lib/mail.ts` | `sendMail` over SMTP (lazy nodemailer transport; port 465 = TLS, else STARTTLS) |
| Audit | `web/src/lib/audit.ts` | `writeAudit(executor, entry)` — pass the transaction so audit and change commit together |

## web — admin UI

| Component | Path | Responsibility |
|---|---|---|
| Admin root layout | `web/src/app/admin/layout.tsx` | Admin CSS, `robots: noindex,nofollow`, title template "%s · wtglg staff" |
| Console layout | `web/src/app/admin/(console)/layout.tsx` | Wraps every signed-in page in `<Suspense>` + `AdminShell` |
| Admin shell | `web/src/app/admin/_components/AdminShell.tsx` | `requireStaff()`; nav links filtered by `can()`; name · role; sign-out form |
| Admin home | `web/src/app/admin/(console)/page.tsx` | Redirects to `/admin/queue` |
| Sign-in page | `web/src/app/admin/sign-in/page.tsx`, `SignInForm.tsx` | Already signed in → `/admin`; shows a generic error when `?error=` is present (failed/expired link) |
| Sign-in action | `web/src/app/admin/sign-in/actions.ts` | `requestSignIn` — validates email shape, swallows errors, always returns the same message |
| Sign-out action | `web/src/app/admin/actions.ts` | `signOut` → `/admin/sign-in` |
| Staff page | `web/src/app/admin/(console)/staff/page.tsx` | Invite form; table of all staff with role select and Disable/Re-enable (hidden for your own row) |
| Staff actions | `web/src/app/admin/(console)/staff/actions.ts` | `invite` (then sends the first link), `updateRole`, `updateStatus` |
| Form schemas | `web/src/app/admin/_lib/schemas.ts` | `emailSchema` (trim, lowercase, max 254), `inviteSchema`, `STAFF_ROLES` |
| Form plumbing | `web/src/app/admin/_lib/form.ts`, `_components/ActionForm.tsx` | `ActionState` shape, field errors, echoing values back |

## Data model (`web/src/db/schema.ts`)

| Table | Purpose |
|---|---|
| `staff_users` (Drizzle `user`) | One row per staff member: `email` (unique, stored lowercase), `name`, `role` (`staff_role`: admin \| moderator, default moderator), `status` (`staff_status`: invited \| active \| disabled, default invited), `email_verified`, `invited_by_id` (self-FK, set null) |
| `staff_sessions` (`session`) | better-auth sessions; `token` unique; cascade-deleted with the user |
| `staff_accounts` (`account`) | better-auth provider accounts (no passwords are used) |
| `auth_verifications` (`verification`) | Pending magic-link tokens (`identifier`, `value`, `expires_at`) |
| `staff_scopes` | (`staff_id`, `destination_id`) PK; **empty for a staff member = all destinations** |
| `audit_log` | `actor_type` (staff \| guest \| system), `actor_id`, `action`, `entity_type`, `entity_id`, `before`, `after` (jsonb) |

Table names follow better-auth's model names in code (`user`, `session`, ...) but are prefixed in Postgres so staff identity is clearly separate from anonymous `guests`.

## External dependencies

- **better-auth** (+ `magic-link` plugin, Drizzle adapter, `next-js` cookies helper).
- **SMTP**: Mailpit (`axllent/mailpit` in `compose.yaml`, inbox http://localhost:8025) locally; Amazon SES SMTP in production (`deploy/.env.example`).
- No background jobs: the sign-in email is sent fire-and-forget from the request.
