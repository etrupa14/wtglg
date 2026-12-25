# Local setup

Everything you need to run, test and change wtggrlg on your machine. The app lives in `web/`; the local services it
needs are in `compose.yaml` at the repo root.

## Requirements

- **Node 22** (the version CI and the Docker image use)
- **Docker** with Compose v2 (Docker Desktop, OrbStack, Colima, ...)
- **Google Chrome**, only for the end-to-end tests (Playwright uses your installed Chrome locally)

## First run

```bash
docker compose up -d             # start the services below
cd web
cp .env.example .env             # local defaults that match compose.yaml
npm ci
npm run db:migrate               # create extensions and tables
npm run db:seed                  # reference data: 25 cities (Luzon + Visayas, densest first), 10 categories (idempotent, insert-only)
npm run dev                      # http://localhost:3000
```

Check it is wired up: <http://localhost:3000/api/health> should return `{"ok":true}` (HTTP 200). If the database or
PostGIS is not reachable it returns `{"ok":false}` with HTTP 503; the reason is only in the server log.

## Local services (`compose.yaml`)

| Service | Image | Port(s) | What for |
|---|---|---|---|
| `db` | `imresamu/postgis:17-3.5` (override with `POSTGIS_IMAGE`) | 5432 | Postgres 17 + PostGIS. User, password and database are all `wtglg` |
| `storage` | `adobe/s3mock` | 9090 | S3-compatible stand-in for photo storage, bucket `wtglg-photos`, no auth |
| `mail` | `axllent/mailpit` | 1025 (SMTP), 8025 (inbox UI) | Catches every email, e.g. staff sign-in links |

- CI uses the same services with pinned images (`adobe/s3mock` by digest, `axllent/mailpit:v1.30.1`); the local
  `compose.yaml` still uses `latest` for S3Mock and Mailpit.
- Start one service only: `docker compose up -d db`
- Data lives in the `pgdata` and `storage` volumes. `docker compose down -v` wipes them.

## Environment variables (`web/.env.example`)

Copy `web/.env.example` to `web/.env`. The defaults work with `compose.yaml` as is. Production values go in
`/opt/wtglg/.env` on the server (template: `deploy/.env.example`), never in the repo.

| Variable | Meaning | Local (`.env.example`) | Production |
|---|---|---|---|
| `DATABASE_URL` | Postgres connection string | `postgres://wtglg:wtglg@localhost:5432/wtglg` | Built by `deploy/compose.prod.yaml` from `POSTGRES_PASSWORD`; not set by hand |
| `APP_URL` | Public URL of the app (links in emails) | `http://localhost:3000` | `https://<your domain>` |
| `BETTER_AUTH_SECRET` | Signs staff session cookies. Generate with `openssl rand -base64 32` | A dev-only placeholder | A fresh random secret of at least 32 characters. A production server refuses to start with a shorter or placeholder value. Changing it signs everyone out |
| `BETTER_AUTH_URL` | Base URL better-auth uses for callbacks | `http://localhost:3000` | Same as `APP_URL`. Must start with `https://` or a production server refuses to start (`http://localhost` / `http://127.0.0.1` are allowed for local and CI runs of the production build) |
| `ADMIN_EMAIL` | Bootstrap: this address becomes the first admin on first sign-in, but only while no admin exists | `admin@example.com` | The owner's address |
| `SMTP_HOST` | SMTP server | `localhost` (Mailpit) | Amazon SES SMTP endpoint for the region, e.g. `email-smtp.ap-northeast-1.amazonaws.com` |
| `SMTP_PORT` | SMTP port. 465 = TLS; anything else upgrades with STARTTLS when offered | `1025` | `587` |
| `SMTP_USER` / `SMTP_PASSWORD` | SMTP credentials; leave `SMTP_USER` empty for no auth | empty | SES SMTP credentials (not plain IAM keys) |
| `MAIL_FROM` | Sender address | `"wtglg <no-reply@example.com>"` | An address on the SES-verified domain |
| `S3_ENDPOINT` | Custom S3 endpoint. Set only for S3Mock | `http://localhost:9090` | Unset (real S3) |
| `S3_REGION` | Bucket region | `ap-northeast-1` | The Terraform region |
| `S3_BUCKET` | Photo bucket | `wtglg-photos` | Terraform output `photos_bucket` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Static keys. S3Mock locally; in production the access key of the server IAM user (Lightsail has no instance role) | `local` / `local` | Access key of IAM user `wtglg-server`, created by the owner in the IAM console |
| `S3_FORCE_PATH_STYLE` | Path-style bucket URLs (needed by S3Mock) | `true` | Unset |
| `PHOTO_PUBLIC_BASE_URL` | Where processed images are served from | `http://localhost:9090/wtglg-photos` | Terraform output `photo_public_base_url` (the CloudFront domain) |
| `JOBS_DISABLED` | `1` turns off the background job workers in this process | empty (workers on) | Unset |

Other variables you may meet: `E2E_PORT` (Playwright server port, default 3200), `CI` (switches Playwright to CI mode),
`POSTGIS_IMAGE` (compose override for the database image).

## Database workflow

The schema is one file, `web/src/db/schema.ts` (Drizzle). Migrations are SQL files in `web/drizzle/`.

```bash
# 1. edit src/db/schema.ts
npm run db:generate      # write a new migration into drizzle/ — review the SQL
npm run db:migrate       # apply pending migrations
npm run db:studio        # browse the data in Drizzle Studio
npm run db:seed          # reference data (destinations, categories); inserts what is missing, keeps admin edits
npm run db:seed:sample   # sample places + photos, for tests/CI only (refuses NODE_ENV=production)
npm run db:remove-sample # delete the sample places and what hangs off them (idempotent)
npm run db:places:save   # save your places (not photos) to web/data/places.json (local, not committed)
npm run db:places:load   # add them back after a wipe or into a fresh database (skips ones already there)
npm run db:reset-content # saves your places first, then wipes all local content (staff logins kept)
```

- `drizzle/0000_extensions.sql` enables `postgis`, `pg_trgm` and `unaccent` (hand-written: Drizzle does not
  manage extensions). `0001` is the core schema; `0002` adds the one-cover-per-place partial unique index.
- Migrations are forward-only. In production they run from the `migrate` Docker image on every deploy.
- The seed (`scripts/seed.ts`, data in `scripts/reference-data.ts`) inserts the 25 reference cities and 10 categories that are
  missing, by slug, and never updates existing rows, so admin edits survive. It is production-safe; the production
  `migrate` image can run it (see `deploy/README.md`). Your local database has no sample places.
- The sample seed (`scripts/seed-sample.ts`) inserts the sample-only destinations it needs (siargao, el-nido, cebu-city,
  baguio, taguig-bgc), then upserts the sample places and photos by slug (needs `db:seed` first) and
  refuses to run with `NODE_ENV=production` unless `--allow-production` is passed. Sample photos are hotlinked from
  Wikimedia Commons; invented business names are deliberate. `scripts/remove-sample-data.ts` removes them again.
- `drizzle.config.ts`, the `scripts/*.ts` database scripts and the Vitest setup read `web/.env` themselves.

## Tests

| Command | What it runs | Needs |
|---|---|---|
| `npm test` | Vitest, `src/**/*.test.ts` | `docker compose up -d` and `npm run db:migrate` (integration tests use the real local database and S3Mock) |
| `npm run e2e` | Playwright, `e2e/*.spec.ts`, on a phone (Pixel 7) and a desktop profile | Google Chrome. Uses its own `wtglg_e2e` database, created and seeded automatically |
| `npm run lint` | ESLint | — |
| `npm run typecheck` | `next typegen` then `tsc --noEmit` | — |
| `npm run build` | Production build | — (works without a database; see below) |

- **Vitest runs test files one at a time** (`fileParallelism: false`) because they share one database. Integration
  tests create their own rows; they do not reset the database.
- **Playwright** first prepares a separate database (`scripts/e2e-db.ts`: creates `wtglg_e2e` if missing, migrates,
  runs `db:seed` and `db:seed:sample`), then runs `npm run build && npm run start -p 3200` against it, so it tests the
  production build and your own `wtglg` database never gets sample data. The URL is `DATABASE_URL` with the database
  name swapped; set `E2E_DATABASE_URL` to override (CI points it at its disposable database). Playwright refuses to run
  if it would be the same database as `DATABASE_URL` outside CI. Note the build writes to `.next`, which a running
  `npm run dev` also uses. Locally it reuses a
  server already on port 3200 and uses your installed Chrome (`channel: "chrome"`); in CI (`CI` set) it uses the Chromium
  that CI installs, retries once and writes an HTML report. Set `E2E_PORT` to use another port.
- **Build without a database:** `next build` prerenders visitor pages. If the database is unreachable during the build
  (as in the Docker image build), reads fall back to empty results after a short timeout instead of failing the build.

CI (`.github/workflows/ci.yml`) runs lint, typecheck, migrate, unit/integration tests, reference and sample seed, build, e2e and a health
check against the same three services (pinned image versions), then checks that the Docker image builds. Dependabot
(`.github/dependabot.yml`) opens weekly update PRs for GitHub Actions, the `web/` npm packages (minor and patch grouped)
and the `web/` Docker base images.

## Design tokens and styles

- Source: `web/design/tokens.json` (the design system: colours with light and dark themes, spacing, radius, type,
  shadows). Design system reference: <https://claude.ai/artifact/WQF8BPXLkTM2mN8vx1EgNC>
- `npm run tokens` generates `web/src/styles/tokens.css`. Do not edit that file by hand; edit the JSON and regenerate.
- Light is the default; dark follows the OS; `data-theme="light|dark"` on `<html>` forces one.
- Shared component classes are in `web/src/styles/components.css`; admin-only styles in `web/src/styles/admin.css`.
- Tailwind v4 is loaded through the Turbopack CSS loader (`next.config.ts`). Font: Plus Jakarta Sans. Icons: Lucide.

## Background jobs

Photo processing runs on **pg-boss**, a queue stored in Postgres (schema `pgboss`, created on first start). The
workers start inside the Next.js server from `src/instrumentation.ts` (Node runtime only, not during `next build`).

- Turn them off with `JOBS_DISABLED=1` (enqueueing then does nothing either).
- Queue `photo.process`: 5 retries with backoff, 1 job at a time per process (image decoding is memory-hungry).
- There is no separate worker process: if the web server is not running, nothing is processed.

## Signing in locally

1. Open <http://localhost:3000/admin>. Without a session you are sent to `/admin/sign-in`.
2. Enter `ADMIN_EMAIL` (default `admin@example.com`). If no admin exists yet, this creates one.
3. Open Mailpit at <http://localhost:8025> and click the link (valid 15 minutes, single use).
4. As admin, invite moderators from **Staff**. They sign in the same way; the first sign-in activates them.

The sign-in page answers the same way for every address, so it never reveals who is staff. If no email arrives, the
address is not staff, is disabled, or a rate limit was hit: 5 requests per hour per address, or 10 per 10 minutes per
client IP. Locally there is no Caddy to set `X-Forwarded-For`, so all local requests share one IP bucket. The limits
live in memory: restarting the dev server resets them.

## Secrets policy

- Only `*.example` files are committed: `web/.env.example`, `deploy/.env.example`, `infra/terraform.tfvars.example`.
  They hold placeholders, never real values.
- `.gitignore` files exclude: `.env` and `.env.*` (except `.env.example`), `infra/*.tfvars`, Terraform state and plans
  (`infra/.gitignore`), `.aws/`, `*.pem`, `*.key`, `.claude/settings.local.json` and `.mcp.json`.
- CI uses dummy, non-secret values written into the workflow. Deploys are pulled by the server (no AWS credentials in GitHub at all). The one long-lived AWS key (the
  server IAM user, S3 only) lives only in the server `.env`.
- Before committing, check `git status` for anything that looks like credentials. If a secret is ever committed, rotate it;
  deleting the file is not enough.

## Common problems

| Symptom | Fix |
|---|---|
| `connect ECONNREFUSED 127.0.0.1:5432`, or `DATABASE_URL is not set` | Start Docker and `docker compose up -d`; make sure `web/.env` exists |
| `port is already allocated` on 5432, 9090, 1025 or 8025 | Another Postgres or service is using the port. Stop it (`lsof -i :5432`), or change the left side of the port mapping in `compose.yaml` and the matching URL in `.env` |
| Port 3000 or 3200 in use | Stop the other server, run `npm run dev -- -p 3001`, or set `E2E_PORT` |
| `relation "..." does not exist` | Run `npm run db:migrate` |
| Empty home screen | Run `npm run db:seed`. Only active destinations are shown (they may have no places yet) |
| S3Mock instead of MinIO? | MinIO no longer publishes the images this setup used, so S3Mock is the local S3 stand-in. It runs as `root` in `compose.yaml` because its default user cannot write to the named volume |
| Photos upload but never get variants | Workers are off (`JOBS_DISABLED=1`) or the dev server is not running; check the server log for `[jobs]` |
| HEIC (iPhone) photos rejected | Not supported: sharp's prebuilt binaries cannot decode HEIC. Allowed: JPEG, PNG, WebP up to 15 MB |
| Odd build or route errors after switching branches | Stop the dev server, `rm -rf web/.next`, start again |
| `npm run start` fails with `Insecure auth configuration: ...` | The production build checks `BETTER_AUTH_SECRET` (≥ 32 characters, not a placeholder unless the URL is localhost) and `BETTER_AUTH_URL` (https, or `http://localhost` / `http://127.0.0.1`). Fix the values in `.env` |
| `npm run e2e` cannot find Chrome | Install Google Chrome (locally Playwright uses the installed Chrome, not a downloaded browser) |
