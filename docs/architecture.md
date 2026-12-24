# Architecture

How wtggrlg fits together today. The code is the source of truth; where this page and the code disagree, the code wins
(and this page should be fixed). Planned parts are marked **planned**.

## Overview

One Next.js application serves both the visitor screens and the staff admin. It runs as a single container on one
EC2 instance, next to Postgres (with PostGIS) and Caddy. Photos go straight from the browser to S3 and are served by
CloudFront. Staff sign-in emails go out through Amazon SES.

```mermaid
flowchart LR
  B[Browser / PWA<br/>visitor or staff]

  subgraph EC2["EC2 instance (Docker Compose)"]
    C[Caddy<br/>HTTPS, Let's Encrypt]
    subgraph N["Next.js server (web)"]
      P[Pages<br/>server components, 'use cache']
      SA[Server actions<br/>admin forms]
      RH[Route handlers<br/>/api/auth, /api/health]
      W[pg-boss workers<br/>photo.process]
    end
    DB[(Postgres 17<br/>PostGIS, pg_trgm, unaccent<br/>+ pgboss schema)]
  end

  S3[(S3 photos bucket<br/>originals/ private<br/>public/ variants)]
  CF[CloudFront<br/>serves public/* only]
  SES[Amazon SES<br/>SMTP]

  B <-->|HTTPS| C <--> N
  P & SA & RH & W <--> DB
  B -- presigned PUT original --> S3
  W <-- read original / write WebP variants --> S3
  CF --> S3
  B -- GET images --> CF
  SA -- sign-in link --> SES
```

Locally the same app talks to the services in `compose.yaml`: Postgres/PostGIS, S3Mock (instead of S3 and CloudFront)
and Mailpit (instead of SES). See [setup.md](setup.md).

### Where the code is

| Area | Path |
|---|---|
| Visitor routes | `web/src/app/page.tsx` (home), `[city]/`, `[city]/[place]/`, `near/`, `plans/`, `plans/[planId]/`, `plans/shared/` |
| Admin routes | `web/src/app/admin/` (`sign-in/`, and under `(console)/`: dashboard, `staff/`, `destinations/`, `categories/`, placeholders `places/` and `queue/`) |
| API | `web/src/app/api/auth/[...all]` (better-auth), `web/src/app/api/health` |
| Admin gate | `web/src/proxy.ts` (cookie check only; real checks are server-side) |
| Job startup | `web/src/instrumentation.ts` |
| Schema / DB | `web/src/db/schema.ts`, `web/src/db/index.ts`, `web/drizzle/` |
| Domain code | `web/src/lib/`: `auth/`, `permissions.ts`, `identity/`, `places/`, `data/`, `photos/`, `images/`, `storage/`, `jobs/`, `plans/store.ts`, `maps.ts`, `audit.ts`, `mail.ts` |

## Flows

### Visitor read path

1. Visitor pages are server components. They read through `web/src/lib/data/index.ts`, which only returns
   **approved** places and photos in **active** destinations.
2. Each read is a `"use cache"` function with `cacheLife("minutes")` (categories: `"hours"`) and a cache tag:
   - `places`: lists that span destinations (home, near me, top picks, recent photos)
   - `destination:<slug>`: one destination's list and its place pages
   - `categories`
3. Pages are prerendered (`generateStaticParams`) and served from cache; places added later render on demand and are
   then cached. `cacheComponents` and `partialPrefetching` are on in `next.config.ts`.
4. Places with photos sort first; photos sort cover first, then by `sort_order`.
5. **Near me** (`/near`): the page ships the approved places; the browser asks for the visitor's location and sorts
   them by distance locally. The location is never sent to the server.
6. **Navigation** uses plain Google Maps URLs (`web/src/lib/maps.ts`), no API key. A route with more than 11 stops is
   split into several links (Google Maps allows 9 waypoints between origin and destination).

### Staff write path

```mermaid
sequenceDiagram
  participant S as Staff (browser)
  participant A as Server action / service
  participant DB as Postgres
  participant C as Next.js cache
  S->>A: submit form
  A->>A: requireStaff() / requireCan(action)
  A->>DB: BEGIN; lock row; validate (zod); write change
  A->>DB: insert audit_log (actor, action, before, after)
  A->>DB: COMMIT
  A->>C: revalidatePublicData(destination slugs) → revalidateTag(places, destination:<slug>)
  C-->>S: next visitor read is fresh
```

- Every staff action goes through `requireCan()` (`web/src/lib/auth/session.ts`), which loads the staff member fresh
  from the database and asks `can()` (`web/src/lib/permissions.ts`). Not allowed → 404, so admin-only pages are not
  advertised.
- `writeAudit()` (`web/src/lib/audit.ts`) runs inside the same transaction as the change.
- The places service (`web/src/lib/places/service.ts`) expires the public cache tags after commit when a change is
  visible to visitors (approve, merge, edits to approved places, create-and-approve).
- Destination and category admin actions currently refresh only their admin page, not the public cache tags; public
  pages pick up those changes when `cacheLife` expires (see Known limitations).

### Photo pipeline

```mermaid
sequenceDiagram
  participant B as Browser
  participant App as Next.js
  participant S3 as S3 (S3Mock locally)
  participant Q as pg-boss (Postgres)
  participant W as Worker (in Next.js)
  B->>App: requestPhotoUpload(place, type, size, rightsConfirmed=true)
  App->>App: reject unless rightsConfirmed === true; validate JPEG/PNG/WebP ≤ 15 MB
  App->>App: insert photos row (status pending, rights_confirmed_at) + audit
  App-->>B: presigned PUT for originals/<place>/<photo> (10 min, type + length signed)
  B->>S3: PUT original
  B->>App: confirmPhotoUploaded(photo)
  App->>S3: HEAD: exists, size, type? (else delete + error)
  App->>Q: enqueue photo.process (deduped per photo)
  Q->>W: job
  W->>S3: GET original
  W->>W: sharp: auto-rotate, strip all metadata, WebP 480/960/1600 (no upscaling), tiny placeholder
  W->>S3: PUT public/<place>/<photo>/<width>.webp (immutable cache)
  W->>App: update photos row: variants, size, placeholder, processed_at
```

- Processing never changes `status`. A photo is public only after staff set it to `approved`
  (`setPhotoStatus`), and only an approved photo can be the cover (`setCoverPhoto`; a partial unique index allows one
  cover per place).
- CloudFront can read only `public/*`, so originals (which may still contain EXIF/GPS) are never public in production.
- **Built:** the library functions and the job. **Not built:** the upload and approval screens that call them.

### Staff sign-in (magic link)

```mermaid
sequenceDiagram
  participant U as Person
  participant App as Next.js (better-auth)
  participant DB as Postgres
  participant M as SMTP (Mailpit / SES)
  U->>App: email on /admin/sign-in
  App->>App: throttle (3 per minute per address, silent)
  App->>DB: resolveSignInTarget(email)
  alt staff (invited or active), or ADMIN_EMAIL while no admin exists
    App-)M: send link (not awaited, 15 min, single use)
  else not staff / disabled
    App->>App: send nothing
  end
  App-->>U: same message either way
  U->>App: open link
  App->>DB: session create: refuse if disabled; invited → active
```

- Magic link only (better-auth `magicLink` plugin): no passwords, no public sign-up (`disableSignUp`).
- Bootstrap: the first sign-in with `ADMIN_EMAIL` creates an active admin, only while there is no admin.
- Disabling a staff member deletes their sessions immediately.
- `web/src/proxy.ts` redirects `/admin/*` to sign-in when there is no session cookie. It is only a shortcut; every
  admin layout, page and action checks again on the server.

### Duplicate detection (place identity)

Code: `web/src/lib/identity/` (pure, unit-tested) and `web/src/lib/places/matches.ts` (database search).

1. **Normalise.** Names are lowercased, accents removed (`unaccent`-style folding) and filler words dropped;
   addresses are normalised; external identifiers are normalised per kind: Google place ID, Facebook page URL,
   Instagram handle, Threads handle, website domain, phone (E.164, Philippines by default).
2. **Hard rule.** `place_identifiers` has a unique `(kind, value_normalized)`. Creating or editing a place whose
   identifier already belongs to another place fails with a `DuplicateIdentifierError` that names the existing place
   (or the place it was merged into).
3. **Fuzzy suggestions.** `findMatches()` gathers candidates with three cheap queries: exact identifier, within 500 m
   (PostGIS `ST_DWithin`), or a similar name in the same destination (`pg_trgm` similarity ≥ 0.5). It then scores each
   with `scoreMatch()`: name 0.5, distance 0.35 (full within 150 m), address 0.15, with a floor for same-name-nearby.
   Scores ≥ 0.35 are returned, best first; ≥ 0.75 counts as a likely duplicate. Merged and rejected places are ignored.
4. **Humans decide.** Matching only suggests. Staff choose new place, merge, or reject. `mergePlaces()` moves photos,
   identifiers and plan items to the survivor, redirects the old slug, and marks the source `merged`.
5. **Slugs** are made from the name (a trailing destination name is dropped, since it is already in the URL), unique per
   destination with `-2`, `-3` suffixes. Renaming a published place or merging writes a `slug_redirects` row.

**Not built yet:** the admin screen that shows these suggestions while creating a place, and the place page following
`slug_redirects` (old URLs currently 404).

## Data model

All tables are defined in `web/src/db/schema.ts`. Locations are PostGIS `geometry(Point, 4326)`, cast to geography for
distance queries.

| Group | Tables | Notes |
|---|---|---|
| Staff and auth | `staff_users`, `staff_sessions`, `staff_accounts`, `auth_verifications` | better-auth's model names mapped to these tables. `staff_users` adds `role` (admin, moderator), `status` (invited, active, disabled), `invited_by_id` |
| Permissions | `staff_scopes` | (staff, destination). Empty for everyone today = all destinations |
| Reference data | `destinations`, `categories` | Destinations have `kind` (city, municipality, island, area), province, island group (Luzon, Visayas, Mindanao), country `PH`, centre point, `is_active` |
| Places | `places`, `place_identifiers`, `slug_redirects` | Place `status`: pending, approved, rejected, hidden, merged. Slug unique per destination |
| Photos | `photos` | Status pending, approved, rejected; `variants` (JSON), `rights_confirmed_at` (required), credit, source URL, submitter (guest or staff) |
| Guests and plans | `guests`, `plans`, `plan_items` | Tables exist; **not used yet** (plans live in the browser for now) |
| Intake | `source_imports`, `submissions` | Tables exist; **not used yet** (M6, M7) |
| Audit | `audit_log` | Actor (staff, guest, system), action, entity, before/after JSON |
| Jobs | schema `pgboss` | Created and managed by pg-boss at runtime, not by migrations |

```mermaid
erDiagram
  destinations ||--o{ places : contains
  categories ||--o{ places : classifies
  places ||--o{ place_identifiers : "identified by"
  places ||--o{ slug_redirects : "old slugs"
  places ||--o{ photos : has
  places |o--o{ places : "merged into"
  staff_users ||--o{ staff_scopes : "limited to"
  destinations ||--o{ staff_scopes : ""
  staff_users ||--o{ staff_sessions : ""
  guests ||--o{ plans : owns
  plans ||--o{ plan_items : ""
  places ||--o{ plan_items : ""
  guests |o--o{ photos : submitted
  staff_users |o--o{ photos : submitted
  places |o--o{ submissions : about
  source_imports |o--o{ submissions : from
```

Indexes worth knowing: GiST on `places.location`; GIN trigram on `places.name_normalized`; `(destination_id, status)`
on places; unique `(destination_id, slug)`; unique `(kind, value_normalized)` on identifiers; partial unique index for
one cover photo per place.

## Key decisions

| Decision | Why |
|---|---|
| One Next.js app for visitors and admin | One deployable, one image, shared domain code |
| Postgres in a container on one EC2 instance, not RDS | RDS would cost more than the server once the AWS credits end. The app only reads `DATABASE_URL`, so moving later is a config change |
| PostGIS + `pg_trgm` + `unaccent` | Distance queries and fuzzy, accent-insensitive name matching for duplicate detection, inside the database |
| Drizzle ORM, SQL migrations in the repo | SQL-first, typed, handles PostGIS geometry |
| better-auth with magic links, staff only | No passwords to manage; visitors never log in. (The plan named Auth.js; the code uses better-auth) |
| `can()` as the single permission check, with `staff_scopes` | Limiting a moderator to some destinations later means adding rows and a UI, not changing call sites |
| One pipeline for every change (service + audit in one transaction) | Identity checks and the audit log always run, whoever makes the change |
| Cache Components with tags, expired after writes | Visitor pages are prerendered and fast; staff see their changes at once |
| Lazy database connection (`web/src/db/index.ts`) and build fallbacks | `next build` works without a database (Docker image build) |
| Presigned uploads direct to S3 | Large files never pass through the small server |
| sharp re-encode to WebP in a background job | Fast mobile images; all metadata (incl. GPS) dropped |
| pg-boss queue inside Postgres, workers in the web process | No extra infrastructure on a 2 GB box |
| Google Maps URLs for navigation and routes | No API key, no billing |
| Guest plans in `localStorage` for now | Lets the visitor flow work before server-side plans (M5) exist |
| Caddy for HTTPS; CloudFront only for photos | Automatic certificates with no load balancer; CloudFront's free allowance covers image traffic |
| arm64 images in GHCR, deploy over SSM with GitHub OIDC | Graviton is cheaper; no SSH port and no long-lived AWS keys |

## Security and privacy

- **Photo metadata:** sharp strips EXIF, GPS and ICC from every published variant. Originals stay in the private
  `originals/` prefix; CloudFront serves only `public/*`.
- **Photo rights:** an upload is refused unless the rights box was ticked (`rightsConfirmed === true`), and the time is
  stored. Uploaded photos are `pending` until staff approve them.
- **Upload limits:** JPEG, PNG and WebP only, 15 MB max; the presigned URL signs the content type and length and expires
  after 10 minutes; the object is checked again with a HEAD before processing; sharp limits input to 100 MP.
- **Admin is not indexed:** the admin layout sets `robots: noindex, nofollow`.
- **Sign-in does not reveal staff:** same response for every address; the email is sent without waiting for SMTP, so
  response time does not depend on it; throttling is silent.
- **Server-side checks:** the proxy is only a redirect shortcut; pages and actions re-check the session and permissions,
  loading role and status fresh from the database.
- **Location stays in the browser:** `/near` sorts places on the device; coordinates are never sent to the server.
- **Audit trail:** staff, destination, category, place and photo changes write `audit_log` entries.
- **Infrastructure:** no SSH (SSM only), IMDSv2 required, encrypted EBS and S3, public access blocked on buckets.
- **Visitors are anonymous:** there are no visitor accounts or visitor emails.

## Known limitations

- No admin screen yet for places, duplicate warnings, photo upload or photo approval; the service functions exist and
  are tested, but staff cannot use them from the UI.
- No review queue (M6), community submissions, paste-a-link imports (M7), or anti-spam (Turnstile, rate limits).
- Plans are per browser (`localStorage`); shared plans put the stops in the URL. No server-side plans or share tokens (M5).
- `slug_redirects` are written but not read: an old place URL returns 404.
- Destination and category changes in admin do not expire the public cache; the visitor pages catch up within minutes
  (categories within hours).
- The `photos.blurhash` column holds a tiny WebP data-URL placeholder, not a blurhash string.
- HEIC photos are not accepted.
- PWA: there is a web app manifest but no service worker yet (not installable offline).
- The root layout still shows a "Preview with sample data" footer, and UI strings, emails and the manifest still say
  "wtglg".
- Sign-in throttling is per process and in memory (fine for one instance).
- Background jobs run only while the web server runs; there is no separate worker.
