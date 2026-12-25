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
    LNK[lib/auth/link.ts<br/>IP + email limits, signInMagicLink]
    RL[lib/rate-limit.ts<br/>createRateLimiter, clientIp]
    CFG[lib/auth/config.ts<br/>assertAuthConfig]
    BA[lib/auth/server.ts<br/>better-auth + magicLink plugin]
    ACC[lib/auth/access.ts<br/>resolveSignInTarget]
    EM[lib/auth/emails.ts]
    MAIL[lib/mail.ts<br/>nodemailer]
    API[/api/auth/[...all]/]
    SES[lib/auth/session.ts<br/>getStaff / requireStaff / requireCan / requireCanAnywhere]
    CAN[lib/permissions.ts<br/>can() / canAnywhere()]
    SA[lib/auth/staff-admin.ts<br/>invite / changeRole / setDisabled]
    STA[staff/actions.ts]
    AUD[lib/audit.ts]
  end
  DB[(Postgres<br/>staff_users, staff_sessions,<br/>auth_verifications, staff_scopes,<br/>audit_log)]
  SMTP[[SMTP<br/>Mailpit / SES]]

  SIF --> SIA --> LNK --> BA
  LNK --> RL
  BA --> CFG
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
| better-auth instance | `web/src/lib/auth/server.ts` | Magic-link-only auth (`emailAndPassword` disabled, `disableSignUp: true`), every unused endpoint switched off (`disabledPaths`: only magic-link sign-in and verify, get-session, sign-out, `ok`, `error` remain), 15-minute links stored hashed (`storeToken: "hashed"`), better-auth `rateLimit` per client IP on direct HTTP calls (production only: 60/min overall, `/sign-in/magic-link` 5 per 10 min, `/magic-link/verify` 20 per 10 min), `sendMagicLink` applies the access rule, session `create.before` hook refuses disabled/missing staff, `create.after` hook activates invited staff. Calls `assertAuthConfig()` at load. `nextCookies()` plugin last |
| Auth config check | `web/src/lib/auth/config.ts` | `assertAuthConfig` — in production (not during `next build`) throws `Insecure auth configuration` when `BETTER_AUTH_SECRET` is < 32 chars or a placeholder, or `BETTER_AUTH_URL` is not https; a `http://localhost` / `http://127.0.0.1` URL allows the dev/CI placeholder secrets |
| Rate limiter | `web/src/lib/rate-limit.ts` | `createRateLimiter({ windowMs, max, maxKeys = 5000 })` — in-process sliding window, bounded memory; `clientIp(headers)` — first `x-forwarded-for` value (set by Caddy) or `"unknown"` |
| Log helper | `web/src/lib/log.ts` | `errorCode(err)` — the error's `code` or `name`, never its message (SMTP messages can contain the address) |
| Delivery mode | `web/src/lib/auth/delivery.ts` | `awaitingDelivery` / `mustAwaitDelivery` — invites await the email send so failures reach the admin |
| Access rule | `web/src/lib/auth/access.ts` | `normalizeEmail`, `resolveSignInTarget` — who may receive a link; bootstraps the first admin from `ADMIN_EMAIL` |
| Link request | `web/src/lib/auth/link.ts` | `signInIpAllowed(headers)` — per-client-IP limit (10 per 10 min); `requestSignInLink` — silent per-email limit (5 per hour), then `auth.api.signInMagicLink` with `callbackURL: "/admin"`, `errorCallbackURL: "/admin/sign-in"`; `awaitSend` for invites |
| Emails | `web/src/lib/auth/emails.ts` | `signInEmail` — "Your wtglg sign-in link" vs "You're invited to the wtglg team" wording; HTML-escaped |
| Session helpers | `web/src/lib/auth/session.ts` | `loadStaff` (fresh DB read incl. scopes), `getStaff` (React `cache`, active only), `requireStaff` (redirect to sign-in), `requireCan(action, { destinationId })` (404 if not allowed), `requireCanAnywhere(action)` (list pages: 404 unless allowed in at least one destination) |
| Staff management | `web/src/lib/auth/staff-admin.ts` | `inviteStaff`, `changeRole`, `setDisabled` — each re-checks `staff.manage`, runs in a transaction, writes audit; `changeRole` / `setDisabled` lock all admin rows first and refuse to leave zero active admins |
| Browser client | `web/src/lib/auth/client.ts` | `authClient` (better-auth React + magicLinkClient) for client components; sign-in itself goes through a server action |
| Permissions | `web/src/lib/permissions.ts` | Pure `can(staff, action, { destinationId })` (fails closed for scoped moderators without `destinationId`), `canAnywhere(staff, action)` for menus and list pages, `StaffActor`, `Action` union, `RULES` table. Also called inside the domain services (places, photos, submissions), which take a `StaffActor` and re-check every change |
| Auth HTTP route | `web/src/app/api/auth/[...all]/route.ts` | `toNextJsHandler(auth)` — magic-link sign-in and verify, get-session, sign-out; disabled paths answer 404 |
| Proxy (middleware) | `web/src/proxy.ts` | Optimistic gate on `/admin/:path*`: no session cookie → redirect to `/admin/sign-in`. Does not validate the session |
| Mail transport | `web/src/lib/mail.ts` | `sendMail` over SMTP (lazy nodemailer transport; port 465 = TLS, else STARTTLS) |
| Audit | `web/src/lib/audit.ts` | `writeAudit(executor, entry)` — pass the transaction so audit and change commit together |

## web — admin UI

| Component | Path | Responsibility |
|---|---|---|
| Admin root layout | `web/src/app/admin/layout.tsx` | Admin CSS, `robots: noindex,nofollow`, title template "%s · wtglg staff" |
| Console layout | `web/src/app/admin/(console)/layout.tsx` | Wraps every signed-in page in `<Suspense>` + `AdminShell` |
| Admin shell | `web/src/app/admin/_components/AdminShell.tsx` | `requireStaff()`; two nav items filtered by `canAnywhere()` (Places, Review with the waiting count from `reviewCount`), a Settings gear (`/admin/settings`, shown if the user can manage destinations, categories or staff) and a sign-out form; `AdminNav.tsx` marks the current item |
| Admin home | `web/src/app/admin/(console)/page.tsx` | Redirects to `/admin/places`. `/admin/settings` lists Destinations, Categories and Staff, each only if `can()` allows it |
| Sign-in page | `web/src/app/admin/sign-in/page.tsx`, `SignInForm.tsx` | Already signed in → `/admin`; shows a generic error when `?error=` is present (failed/expired link) |
| Sign-in action | `web/src/app/admin/sign-in/actions.ts` | `requestSignIn` — validates email shape, checks the per-IP limit, swallows errors (logs only the error code), always returns the same message |
| Sign-out action | `web/src/app/admin/actions.ts` | `signOut` → `/admin/sign-in` |
| Staff page | `web/src/app/admin/(console)/staff/page.tsx` | Invite form; table of all staff with role select and Disable/Re-enable (hidden for your own row) |
| Staff actions | `web/src/app/admin/(console)/staff/actions.ts` | `invite` (then sends the first link and awaits it; a send failure is shown to the admin), `updateRole`, `updateStatus` |
| Form schemas | `web/src/app/admin/_lib/schemas.ts` | `emailSchema` (trim, lowercase, max 254), `inviteSchema`, `STAFF_ROLES` |
| Form plumbing | `web/src/app/admin/_lib/form.ts`, `_components/ActionForm.tsx` | `ActionState` shape, field errors, echoing values back |

## Data model (`web/src/db/schema.ts`)

| Table | Purpose |
|---|---|
| `staff_users` (Drizzle `user`) | One row per staff member: `email` (unique, stored lowercase), `name`, `role` (`staff_role`: admin \| moderator, default moderator), `status` (`staff_status`: invited \| active \| disabled, default invited), `email_verified`, `invited_by_id` (self-FK, set null) |
| `staff_sessions` (`session`) | better-auth sessions; `token` unique; cascade-deleted with the user |
| `staff_accounts` (`account`) | better-auth provider accounts (no passwords are used) |
| `auth_verifications` (`verification`) | Pending magic-link tokens (`identifier` holds the hashed token, `value`, `expires_at`) |
| `staff_scopes` | (`staff_id`, `destination_id`) PK; **empty for a staff member = all destinations** |
| `audit_log` | `actor_type` (staff \| guest \| system), `actor_id`, `action`, `entity_type`, `entity_id`, `before`, `after` (jsonb) |

Table names follow better-auth's model names in code (`user`, `session`, ...) but are prefixed in Postgres so staff identity is clearly separate from anonymous `guests`.

## External dependencies

- **better-auth** (+ `magic-link` plugin, Drizzle adapter, `next-js` cookies helper).
- **SMTP**: Mailpit (`axllent/mailpit` in `compose.yaml`, inbox http://localhost:8025) locally; Amazon SES SMTP in production (`deploy/.env.example`).
- No background jobs: the sign-in email is sent fire-and-forget from the request (invites await it).
