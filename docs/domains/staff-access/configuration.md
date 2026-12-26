# Staff access — configuration

No feature flags. Values below come from `web/.env.example` (local) and `deploy/.env.example` (production); secrets are names only.

| Type | Name | Purpose | Values / default |
|---|---|---|---|
| Env var | `BETTER_AUTH_URL` | Base URL used to build magic links and check request origin | local `http://localhost:3000`; prod `https://<your-domain>` — production refuses to start unless it is https (localhost/127.0.0.1 http allowed for local and CI runs) |
| Env var | `BETTER_AUTH_SECRET` | Signs sessions/tokens | secret — production refuses to start if it is shorter than 32 characters or a placeholder (`openssl rand -base64 32`) |
| Env var | `ADMIN_EMAIL` | Email allowed to bootstrap the first admin while no admin exists | e.g. `admin@example.com` |
| Env var | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | "Continue with Google" on the sign-in page; hidden unless both are set. Google Cloud → Google Auth Platform → Clients (Web application), redirect URI `<BETTER_AUTH_URL>/api/auth/callback/google`; only the default email/profile/openid scopes | empty (off); secrets in prod |
| Env var | `SMTP_HOST` | SMTP server | local `localhost` (Mailpit); prod `email-smtp.<region>.amazonaws.com` (SES) |
| Env var | `SMTP_PORT` | SMTP port; 465 = implicit TLS, others STARTTLS | local `1025`; prod `587`; code default `587` |
| Env var | `SMTP_USER` / `SMTP_PASSWORD` | SMTP credentials (SES SMTP credentials in prod) | empty locally (no auth); secrets in prod |
| Env var | `MAIL_FROM` | From header | e.g. `"wtglg <no-reply@example.com>"` |
| Constant | `LINK_MINUTES` (`lib/auth/server.ts`) | Magic-link lifetime | 15 |
| Constant | `emailLimiter` (`lib/auth/link.ts`) | Per-email sign-in limit | 5 per hour |
| Constant | `ipLimiter` (`lib/auth/link.ts`) | Per-client-IP sign-in limit (form only) | 10 per 10 minutes |
| Constant | `maxKeys` (`lib/rate-limit.ts`) | Keys tracked per limiter | 5000 |
| Constant | `rateLimit` (`lib/auth/server.ts`) | better-auth per-IP limit on direct `/api/auth/*` calls; production only | 60 per 60 s overall; `customRules`: `/sign-in/magic-link` 5 per 600 s, `/magic-link/verify` 20 per 600 s |
| Constant | `MIN_SECRET_LENGTH`, `PLACEHOLDER`, `LOCAL_URL` (`lib/auth/config.ts`) | Production auth-config check | 32; `change-me`, `dev-only-secret`, `ci-only-secret`; `http://localhost` / `http://127.0.0.1` |
| Constant | `UNUSED_ENDPOINTS` (`lib/auth/server.ts`) | better-auth `disabledPaths` | every endpoint except magic-link sign-in/verify, `/callback/google` (Google sign-in starts from the server action `continueWithGoogle`, not over HTTP), get-session, sign-out, ok, error |
| Header | `X-Forwarded-For` | Client IP for the per-IP limits (first value; the form limiter and better-auth `rateLimit`) | set by Caddy (`deploy/Caddyfile`, `reverse_proxy`) |
| Constant | `callbackURL` / `errorCallbackURL` (`lib/auth/link.ts`) | Where the link lands | `/admin` / `/admin/sign-in` |
| Data | `staff_scopes` rows | Limit a moderator to destinations | none (= all destinations) |

`sendMail` throws `SMTP_HOST is not set.` / `MAIL_FROM is not set.` if either is missing; because the sign-in email is fire-and-forget, that shows up only in the server log (as an error code/name). Invites await the send, so the admin sees the failure.
