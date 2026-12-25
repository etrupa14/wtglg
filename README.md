# wtggrlg

**Where to go, get ready, let's go.** A community-driven, mobile-first places app (PWA), launching in the Philippines.

> Naming: the product is **wtggrlg** (domain `wtggrlg.com`, registered; the site is not live yet). The repo folder, the GitHub repo
> (`wtglg`), the database name, Docker volumes, S3 bucket names and some UI strings still use **wtglg**, the old working
> name. They are left as they are on purpose.

## What it does

- **Visitors** pick a destination ("Where to?"), browse a calm, photo-first feed of places, open a place (photos,
  Google Maps navigation, add to plan) and build multi-stop plans with route links and share links. No login: plans are
  kept in the browser and backed up to the server under an anonymous guest cookie.
- **Visitors contribute.** They can suggest a place, suggest an edit, report a problem and add a photo.
- **Everything is reviewed.** Staff entries, community suggestions and photos are approved by the owner (admin) or
  appointed moderators before anything is public. Paste-a-link imports of public posts (Facebook, Instagram, Threads)
  are planned and will go through the same review.
- **No duplicates.** A place identity system (external identifiers, distance, name and address similarity) flags
  likely duplicates so staff can merge instead of creating a second copy.
- **Photo rights.** Every photo upload needs an "I took this photo / I have permission" confirmation, and photos stay
  pending until approved. Uploaded images are re-encoded with all metadata (EXIF, GPS) removed.

## Status

Milestones come from [`docs/plans/mvp-build-plan.md`](docs/plans/mvp-build-plan.md). "Done" means built and verified
locally; CI has not run on GitHub yet and nothing is deployed.

| Milestone | Scope | Status |
|---|---|---|
| M0 | Scaffold, Docker, CI, production Dockerfile + compose, Terraform | Done locally. CI workflow written, not yet run on GitHub |
| M1 | Staff magic-link sign-in, `can()` permissions, admin pages for staff, destinations, categories | Done. `can()` enforces destination scopes, but there is no screen to assign them yet (no scope rows = all destinations) |
| M2 | Places: identity library, places service, duplicate matching, seed, Places admin | Done. `/admin/places`: list, search and filters; create with a live duplicate check; edit; approve / reject (with note) / hide / unhide / re-open / merge, each confirmed; audit history. The service checks permissions itself. Old URLs of renamed and merged places redirect. Gap: identifiers (social links, Google place ID) can only be set when creating a place |
| M3 | Public discovery, PWA manifest, first deploy | Visitor screens and manifest exist. No service worker. Not deployed |
| M4 | Photos: presigned upload with rights confirmation, processing, approve / reject, cover | Done. Visitors "Add a photo" on a place page (rights tick, HEIC → JPEG and downscale in the browser, 10 per hour); staff review at `/admin/photos` and manage a place's photos at `/admin/places/<id>/photos`. The server still can't decode HEIC itself |
| M5 | Guest sessions, server-side plans, share links | Done. Plans are edited offline-first in `localStorage` and synced in the background under the `wtg_guest` cookie (last write wins per plan); share links `/p/<token>`; old `/plans/shared?stops=` links still work. Gaps: old 8-character plan URLs from before the migration don't resolve; stops of merged places are often dropped |
| M6 | Community submissions + review queue | Done. `/suggest` (new place), `/suggest/edit` (edit or report, linked from every place page); limits 5 per guest and 20 per IP per day, honeypot; `/admin/queue` with tabs, duplicate candidates and merge, approve with overrides. Gaps: approve plus place change is not fully atomic; no "my suggestions" page |
| M7 | Paste-a-link imports | Done. `/admin/imports`: paste a post link (Facebook, Instagram, Threads, other), add one or more places with facts only, live duplicate check, into the review queue with an "Imported from ... post" badge and origin filter; `import.create` permission. Optional Facebook Page prefill via Meta's Graph API (off until `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` are set and Meta approves Page Public Metadata Access). No scraping; photos are never imported |

## Quick start

Needs **Node 22** and **Docker**.

```bash
docker compose up -d             # Postgres 17 + PostGIS :5432, S3Mock :9090, Mailpit :1025 / :8025
cd web
cp .env.example .env             # local defaults; no real secrets needed
npm ci
npm run db:migrate
npm run db:seed                  # reference data: destinations and categories (no sample places)
npm run dev                      # http://localhost:3000
```

**Staff sign-in:** go to <http://localhost:3000/admin>, enter the address in `ADMIN_EMAIL` (default `admin@example.com`).
The first sign-in with that address creates the first admin. The sign-in link arrives in Mailpit at
<http://localhost:8025>. More in [`docs/setup.md`](docs/setup.md).

## Checks (same as CI)

```bash
cd web
npm run lint
npm run typecheck
npm test          # Vitest; integration tests need the compose services and a migrated database
npm run e2e       # Playwright; builds the app and serves it on :3200, uses your installed Chrome locally
npm run build
```

## Repo layout

```
compose.yaml          Local services: Postgres/PostGIS, S3Mock, Mailpit
web/                  The app: Next.js 16 (App Router), React 19, TypeScript, Tailwind v4, Drizzle
  src/app/            Routes: visitor screens, /suggest, /p/<token>, /admin, /api/auth, /api/health
  src/lib/            Domain code: auth, permissions, identity, places, photos, images, storage, jobs, data, plans,
                      guests, submissions
  src/db/             Drizzle schema and lazy database connection
  drizzle/            SQL migrations
  design/tokens.json  Design tokens (source for src/styles/tokens.css)
  scripts/            reference seed, sample seed (tests/CI), e2e database setup, token build, sample photo fetcher
  e2e/                Playwright tests
deploy/               Production: compose.prod.yaml, Caddyfile, deploy/backup/bootstrap scripts, runbook
infra/                Terraform for AWS (Lightsail, S3 + CloudFront, SES, IAM, Budgets)
.github/workflows/    ci.yml (checks), deploy.yml (build amd64 images, promote after approval; the server pulls)
docs/                 Documentation (start at docs/README.md)
```

## Documentation

- [`docs/README.md`](docs/README.md): index of all docs
- [`docs/setup.md`](docs/setup.md): local development in detail
- [`docs/architecture.md`](docs/architecture.md): how the system fits together
- [`docs/deployment.md`](docs/deployment.md): getting to production
- [`docs/domains/`](docs/domains/README.md): per-domain docs
- [`docs/plans/mvp-build-plan.md`](docs/plans/mvp-build-plan.md): the MVP plan
