# wtglg — MVP build plan

Status: draft for review · 2026-12-25

## 1. What we're building

A community-driven places app, **launching in the Philippines**. Visitors pick a city ("Where are you going?"), browse places, view approved photos, open Google Maps navigation, and collect places into a trip plan — without logging in. Places come from three routes (staff entry, community submissions, imports from FB groups / Instagram / Threads) and **nothing reaches the public until the admin or a moderator approves it**.

### Roles

| Role | Who | Can |
|---|---|---|
| Admin | Owner | Everything; appoint/remove moderators; configure cities and categories |
| Moderator | Appointed by admin | Review the queue (approve, reject, merge); create and edit places and photos — across **all** destinations for now (see "Moderator scopes") |
| Guest | Any visitor, no login | Browse, build plans, submit places/edits/photos (held for review) |

## 2. Key design decisions

### One pipeline for every source
Staff entry, community submissions and imports all create a **submission** that lands in the same moderation queue. The queue shows the proposed data, its source, and any likely duplicates. Staff can "create and approve" in one step for their own entries, but it still goes through the same code path, so identity checks and the audit log always run.

### Place identity (no duplicates)
Every incoming candidate is matched against existing places, strongest signal first:

1. **External identifier match** — `place_identifiers` holds normalised values per kind: Google place ID, Facebook page URL, Instagram handle, Threads handle, website domain, phone (E.164). An exact hit = same place.
2. **Proximity + name similarity** — PostGIS `ST_DWithin` (≈150 m) combined with `pg_trgm` similarity on the normalised name (lowercase, accents stripped, filler words like "the", "cafe", "restaurant" removed).
3. **Address similarity** as a tiebreaker.

The result is a score and a list of suggested matches shown to the moderator, who decides: **new place**, **merge into existing**, or **reject**. Matching suggests; humans decide.

**Slugs:** `{name}-{city}` in kebab-case, numeric suffix on collision (`kopi-lane-manila-2`). A slug is fixed once published. Renames and merges write to `slug_redirects` so old links keep working.

### Destinations (Philippines first)
The city picker lists **destinations**, not only legal cities: travellers search for "Siargao" or "El Nido", which are an island and a municipality. The `cities` table carries `kind` (city | municipality | island | area), `province`, `region` and `country` (`PH`), so it can group by region and later add other countries without a schema change. Seed list for launch: Metro Manila (Manila, Makati, Taguig/BGC, Quezon City, Pasig), Cebu City, Davao City, Baguio, Siargao, El Nido, Coron, Boracay, Bohol, Iloilo City, La Union, Dumaguete. Admin can activate or hide each one, so a destination shows only once it has approved places.

### Moderator scopes (prepared, not enforced)
Every staff permission check goes through one function, `can(staff, action, { cityId })`. A `staff_scopes` table (staff_id, city_id) exists from day one but is empty: **no rows = access to all destinations**, which is the behaviour now. Limiting a moderator later means adding rows and a UI, with no change to the call sites.

### Photo rights
Anyone uploading a photo (guest or staff) must tick **"I took this photo, or I have the owner's permission to share it"**. Upload is blocked without it. The photo records `rights_confirmed_at`, who confirmed it, and an optional credit name. Confirmed photos are still **pending** and appear publicly only after approval; moderators can reject on rights grounds. Imported social photos stay pending until permission is noted.

### Guest sessions
On the first visit the server sets a long-lived (1 year), httpOnly, signed cookie holding a random guest UUID; a `guests` row is created lazily on first write (plan or submission). Plans belong to the guest. Each plan also gets an unguessable share link, which doubles as a recovery path if the cookie is lost. When accounts arrive later, a login "claims" the guest's plans.

### Navigation and routes
Use Google Maps URLs (no API key, no cost): single place → `https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>`; a plan → `origin`, `destination` and `waypoints` in plan order. Long plans are split because Maps limits waypoints. The MVP orders stops by drag-and-drop; "optimise order" comes later.

### Imports from social platforms
Meta (Facebook, Instagram) and Threads terms forbid automated scraping, and their APIs don't expose group posts. The MVP is **paste-a-link import**: staff paste a post URL plus the caption/text (or use a bookmarklet that captures them from the open page). The system extracts candidate fields, keeps the raw source in `source_imports`, and creates a submission. Automated fetchers can plug in later behind the same `source_imports` interface. **Photos copied from social posts need the owner's permission** before they're published; the photo record stores the credit and source URL.

## 3. Stack

| Concern | Choice | Why |
|---|---|---|
| App | Next.js (App Router), TypeScript, one app for public + admin | Single deployable; server components for fast public pages |
| UI | Tailwind + a headless component kit (e.g. shadcn/ui), themed from the wtglg design system (black / blue / violet, Plus Jakarta Sans, Lucide icons): https://claude.ai/artifact/WQF8BPXLkTM2mN8vx1EgNC | Fast mobile-first UI and admin tables |
| PWA | Web app manifest + service worker (installable, cached shell) | "App-like" without app stores |
| DB | Postgres with **PostGIS** and **pg_trgm** | Geo queries and fuzzy matching for identity |
| ORM / migrations | Drizzle | SQL-first, handles PostGIS via custom types |
| Staff auth | Auth.js (email magic link via Amazon SES) with a `role` on staff users | No passwords; guests never log in |
| Storage | Amazon S3, presigned uploads, served via CloudFront | Uploads go direct from the browser |
| Images | `sharp` resize to WebP variants + blurhash, in a background job | Fast-loading photos on mobile |
| Jobs | pg-boss (queue in Postgres) | No extra infrastructure |
| Anti-spam | Cloudflare Turnstile + per-guest/IP rate limits on submissions | Anonymous submissions need protection |
| Maps on page | MapLibre + OSM-based tiles (optional in MVP) | Avoids Google Maps JS billing; navigation still hands off to Google Maps |
| Tests | Vitest (unit/integration against a real Postgres), Playwright (e2e) | |
| Local dev | docker-compose with `postgis/postgis` | |
| Hosting | AWS on free-plan credits — see "Deployment" | Owner's choice |

### Deployment (AWS, low cost)

AWS no longer gives new accounts 12 months of free usage. Accounts opened after 15 July 2025 get a **Free plan: up to $200 in credits, valid for 6 months**. Older accounts keep the legacy 12-month free tier. So the setup is built to be cheap once the credits run out:

- **One EC2 instance** in `ap-northeast-1` (Tokyo — the owner account only allows this region; Singapore would be closest to PH), Graviton `t4g.small` (or `t4g.micro` to start), running Docker Compose: Next.js app + Postgres/PostGIS + Caddy (automatic HTTPS). A managed database (RDS) would cost more than the server itself once the credits end; Postgres in a container is fine at this scale.
- **S3** for photos, **CloudFront** in front of S3 and the app (CloudFront has an always-free allowance).
- **SES** for staff login emails.
- **Nightly `pg_dump` to S3** with a retention rule, plus EBS snapshots.
- **AWS Budgets alarm** at $1 / $10 from day one.
- Deploy from GitHub Actions: build an ARM image, push it to ECR (or GHCR), SSH/SSM to the box to pull and restart.

Moving to RDS or ECS later doesn't change the app: it only reads `DATABASE_URL` and S3 settings from the environment.

## 4. Data model (first cut)

```
cities            id, slug, name, kind (city|municipality|island|area), province,
                  region, country (default 'PH'), center geography(Point),
                  is_active, sort_order
categories        id, slug, name, icon
staff_users       id, email, name, role (admin|moderator), status, invited_by
staff_scopes      staff_id, city_id            -- empty = all destinations
guests            id uuid, created_at, last_seen_at

places            id, slug (unique), city_id, category_id, name, name_normalized,
                  description, address, address_normalized, location geography(Point),
                  phone, website, hours jsonb, price_level,
                  status (pending|approved|rejected|hidden|merged), merged_into_id,
                  created_at, updated_at, published_at
place_identifiers id, place_id, kind (google_place_id|facebook_url|instagram_handle|
                  threads_handle|website_domain|phone), value_normalized,
                  UNIQUE(kind, value_normalized)
slug_redirects    old_slug (pk), place_id

photos            id, place_id, storage_key, width, height, blurhash,
                  status (pending|approved|rejected), is_cover, sort_order,
                  credit, source_url, submitted_by_guest_id, submitted_by_staff_id,
                  rights_confirmed_at, rights_confirmed_by (guest|staff id)

source_imports    id, platform (facebook|instagram|threads|other), url, raw_text,
                  raw_media jsonb, created_by_staff_id, created_at

submissions       id, kind (new_place|edit|photo|report), place_id null,
                  payload jsonb, origin (staff|community|import), guest_id null,
                  staff_id null, source_import_id null,
                  match_candidates jsonb, status (pending|approved|rejected|merged),
                  reviewed_by, reviewed_at, decision_note

plans             id, guest_id, city_id, name, share_token, created_at, updated_at
plan_items        plan_id, place_id, position, note

audit_log         id, actor_type, actor_id, action, entity_type, entity_id,
                  before jsonb, after jsonb, created_at
```

Indexes: GiST on `places.location`; GIN trigram on `places.name_normalized`; `(city_id, status)` on places.

## 5. App structure

```
app/
  (public)/
    page.tsx                         Home: "Where are you going?" city picker
    [city]/page.tsx                  Places in a city, with category filter
    [city]/[place]/page.tsx          Place detail: photos, info, Navigate, Add to plan
    plans/page.tsx                   My plans (from guest cookie)
    plans/[id]/page.tsx              Plan: reorder, remove, "Open route in Google Maps"
    p/[shareToken]/page.tsx          Shared plan (read-only, "copy to my plans")
    submit/page.tsx                  Suggest a place / photo
  admin/
    queue/                           Moderation queue + duplicate suggestions
    places/  photos/  imports/  cities/  categories/  staff/
  api/                               Upload presign, guest-scoped mutations
lib/
  identity/                          normalise, slugify, match scoring
  moderation/                        approve / reject / merge (transactional, audited)
  guest/                             cookie issue/verify
  maps/                              Google Maps URL builders
db/
  schema/  migrations/  seed/
```

## 6. Milestones

| # | Slice | Domains | Done when |
|---|---|---|---|
| M0 | Scaffold: Next.js, Postgres/PostGIS in docker-compose, Drizzle, lint/typecheck/Vitest/Playwright, CI, production Dockerfile + compose | — | `test`, `lint`, `typecheck`, `build` all green in CI |
| M1 | Staff login, admin can invite moderators, `can()` permission check with empty scopes; destinations (PH seed) + categories admin | staff-access, cities | Admin invites a moderator who can sign in; moderator can't manage staff |
| M2 | Places admin: create/edit with live duplicate check, slug, identifiers, audit | places, place-identity | Creating a near-duplicate shows the match; slugs are unique and stable |
| M3 | Public discovery: city picker, city list, place detail, Navigate link, PWA manifest; **first deploy to AWS** | discovery | Only approved places in active cities are visible; live on a phone over HTTPS |
| M4 | Photos: staff upload with rights checkbox, processing, approve/reject, cover | photos | Upload blocked without the rights tick; only approved photos appear publicly |
| M5 | Guest sessions + trip plans + share link + route link | guest-sessions, trip-plans | Plans survive a browser restart; route opens in Google Maps in plan order |
| M6 | Community submissions + unified moderation queue (approve / reject / merge) | community-submissions, moderation | A guest submission is invisible until approved; merge moves photos and identifiers |
| M7 | Paste-a-link imports into the queue | source-ingestion | A pasted IG/FB/Threads post becomes a submission with duplicate suggestions |

Later: automated fetchers, user accounts (claim guest data), ratings/comments, route optimisation, per-city moderators, offline plans, address search (geocoding).

UI backlog (2026-12-25): place cards as a **photo collage** — one main photo plus small previews of the place's other photos, like a Facebook album post — replacing the single-photo card in the destination feed.

## 7. Open questions

Decided (2026-12-25): launch in the Philippines; moderators cover all destinations, with scopes prepared; host on AWS free-plan credits; photo uploads require a rights confirmation and still go to approval.

1. Categories at launch? Proposed: Food, Café, Bar & nightlife, Beach, Viewpoint, Nature & hike, Island & tour, Stay, Shopping, Hidden gem.
2. Can guests suggest edits to existing places in the MVP, or only new places and photos?
3. Do approved places need opening hours and price level at launch, or are those optional?
4. Was the AWS account opened before 15 July 2025 (legacy 12-month free tier) or after (6-month credits)?
