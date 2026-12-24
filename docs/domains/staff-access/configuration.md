# Staff access — configuration

No feature flags. Values below come from `web/.env.example` (local) and `deploy/.env.example` (production); secrets are names only.

| Type | Name | Purpose | Values / default |
|---|---|---|---|
| Env var | `BETTER_AUTH_URL` | Base URL used to build magic links and check request origin | local `http://localhost:3000`; prod `https://<your-domain>` |
| Env var | `BETTER_AUTH_SECRET` | Signs sessions/tokens | secret — set a long random value in production |
| Env var | `ADMIN_EMAIL` | Email allowed to bootstrap the first admin while no admin exists | e.g. `admin@example.com` |
| Env var | `SMTP_HOST` | SMTP server | local `localhost` (Mailpit); prod `email-smtp.<region>.amazonaws.com` (SES) |
| Env var | `SMTP_PORT` | SMTP port; 465 = implicit TLS, others STARTTLS | local `1025`; prod `587`; code default `587` |
| Env var | `SMTP_USER` / `SMTP_PASSWORD` | SMTP credentials (SES SMTP credentials in prod) | empty locally (no auth); secrets in prod |
| Env var | `MAIL_FROM` | From header | e.g. `"wtglg <no-reply@example.com>"` |
| Constant | `LINK_MINUTES` (`lib/auth/server.ts`) | Magic-link lifetime | 15 |
| Constant | `WINDOW_MS`, `MAX_PER_WINDOW` (`lib/auth/link.ts`) | Per-email sign-in throttle | 60 000 ms, 3 |
| Constant | `callbackURL` / `errorCallbackURL` (`lib/auth/link.ts`) | Where the link lands | `/admin` / `/admin/sign-in` |
| Data | `staff_scopes` rows | Limit a moderator to destinations | none (= all destinations) |

`sendMail` throws `SMTP_HOST is not set.` / `MAIL_FROM is not set.` if either is missing; because the sign-in email is fire-and-forget, that shows up only in the server log.
