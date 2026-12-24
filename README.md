# wtggrlg

**Where to go, get ready, let's go.** A community-driven, mobile-first places app (PWA), launching in the Philippines.

> Naming: the product is **wtggrlg** (planned domain `wtggrlg.com`, not registered yet). The repo folder, the GitHub repo
> (`wtglg`), the database name, Docker volumes, S3 bucket names and some UI strings still use **wtglg**, the old working
> name. They are left as they are on purpose.

## What it does

- **Visitors** pick a destination ("Where to?"), browse a calm, photo-first feed of places, open a place (photos,
  Google Maps navigation, add to plan) and build multi-stop plans with route links. No login: plans belong to an
  anonymous guest session in the browser.
- **Everything is reviewed.** Staff entries, community submissions and paste-a-link imports (Facebook, Instagram,
  Threads) are approved by the owner (admin) or appointed moderators before anything is public.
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
| M1 | Staff magic-link sign-in, `can()` permissions (moderator scopes prepared, not enforced), admin pages for staff, destinations, categories | Done |
| M2 | Places: identity library, places service (create / update / approve / reject / merge), duplicate matching, seed; visitor screens read from the database | Core done. Not built: Places admin screen and the duplicate-warning UI. Slug redirects are written but the place page does not follow them yet |
| M3 | Public discovery, PWA manifest, first deploy | Visitor screens and manifest exist. No service worker. Not deployed |
| M4 | Photos: presigned upload with rights confirmation, processing, approve / reject, cover | Core done (library + background job). Not built: upload and approval screens. HEIC not supported |
| M5 | Guest sessions, server-side plans, share links | Partly: plans live in the browser's `localStorage`; shared plans travel in the URL. Server-side plans and share tokens not built |
| M6 | Community submissions + review queue | Not built (the `/admin/queue` page is a placeholder) |
| M7 | Paste-a-link imports | Not built |

## Quick start

Needs **Node 22** and **Docker**.

```bash
docker compose up -d             # Postgres 17 + PostGIS :5432, S3Mock :9090, Mailpit :1025 / :8025
cd web
cp .env.example .env             # local defaults; no real secrets needed
npm ci
npm run db:migrate
npm run db:seed                  # sample destinations, categories, places, photos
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
  src/app/            Routes: visitor screens, /admin, /api/auth, /api/health
  src/lib/            Domain code: auth, permissions, identity, places, photos, images, storage, jobs, data, plans
  src/db/             Drizzle schema and lazy database connection
  drizzle/            SQL migrations
  design/tokens.json  Design tokens (source for src/styles/tokens.css)
  scripts/            seed, token build, sample photo fetcher
  e2e/                Playwright tests
deploy/               Production: compose.prod.yaml, Caddyfile, deploy/backup/bootstrap scripts, runbook
infra/                Terraform for AWS (EC2, S3 + CloudFront, SES, IAM/OIDC, Budgets)
.github/workflows/    ci.yml (checks), deploy.yml (build arm64 images, deploy over SSM)
docs/                 Documentation (start at docs/README.md)
```

## Documentation

- [`docs/README.md`](docs/README.md): index of all docs
- [`docs/setup.md`](docs/setup.md): local development in detail
- [`docs/architecture.md`](docs/architecture.md): how the system fits together
- [`docs/deployment.md`](docs/deployment.md): getting to production
- [`docs/domains/`](docs/domains/README.md): per-domain docs
- [`docs/plans/mvp-build-plan.md`](docs/plans/mvp-build-plan.md): the MVP plan
