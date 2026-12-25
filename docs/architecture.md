# Architecture

How wtggrlg fits together today. The code is the source of truth; where this page and the code disagree, the code wins
(and this page should be fixed). Planned parts are marked **planned**.

## Overview

One Next.js application serves both the visitor screens and the staff admin. It runs as a single container on one
Lightsail instance in Tokyo (`ap-northeast-1`), next to Postgres (with PostGIS) and Caddy. Photos go straight from the browser
to S3 and, once approved, are served by CloudFront. Staff sign-in emails go out through Amazon SES.

```mermaid
flowchart LR
  B[Browser / PWA<br/>visitor or staff]

  subgraph LS["Lightsail instance (Docker Compose)"]
    C[Caddy<br/>HTTPS, Let's Encrypt<br/>security headers, X-Forwarded-For]
    subgraph N["Next.js server (web)"]
      P[Pages<br/>server components, 'use cache']
      SA[Server actions + services<br/>admin forms, review queue, photo moderation,<br/>visitor suggestions, photo upload, plan sync]
      RH[Route handlers<br/>/api/auth, /api/health]
      W[pg-boss workers<br/>photo.process]
    end
    DB[(Postgres 17<br/>PostGIS, pg_trgm, unaccent<br/>+ pgboss schema)]
  end

  S3[(S3 photos bucket, versioned<br/>originals/ private<br/>processed/ private variants<br/>public/ approved copies)]
  CF[CloudFront<br/>serves public/* only]
  SES[Amazon SES<br/>SMTP]

  B <-->|HTTPS| C <--> N
  P & SA & RH & W <--> DB
  B -- presigned PUT original --> S3
  W <-- read original / write private WebP variants --> S3
  SA -- approve: copy processed/ to public/, reject/unpublish: delete --> S3
  CF --> S3
  B -- GET images --> CF
  SA -- sign-in link --> SES
  SA -- presigned GET: staff previews of private photos --> S3
```

Locally the same app talks to the services in `compose.yaml`: Postgres/PostGIS, S3Mock (instead of S3 and CloudFront)
and Mailpit (instead of SES). See [setup.md](setup.md).

### Where the code is

| Area | Path |
|---|---|
| Visitor routes | `web/src/app/page.tsx` (home), `[city]/`, `[city]/[place]/` (with `AddPhoto.tsx`, `photo-actions.ts`), `near/`, `plans/`, `plans/[planId]/`, `plans/shared/` (old share links), `p/[token]/` (share links), `suggest/`, `suggest/edit/` |
| Admin routes | `web/src/app/admin/` (`sign-in/`, and under `(console)/`: `/admin` redirects to `queue/`; `queue/`, `queue/[id]/`, `photos/`, `places/`, `places/new/`, `places/[id]/`, `places/[id]/photos/`, `staff/`, `destinations/`, `categories/`) |
| API | `web/src/app/api/auth/[...all]` (better-auth), `web/src/app/api/health` |
| Admin gate | `web/src/proxy.ts` (cookie check only; real checks are server-side) |
| Job startup | `web/src/instrumentation.ts` |
| Schema / DB | `web/src/db/schema.ts`, `web/src/db/index.ts`, `web/drizzle/` |
| Domain code | `web/src/lib/`: `auth/`, `permissions.ts`, `identity/`, `places/`, `data/`, `photos/`, `images/`, `storage/`, `jobs/`, `plans/` (`store.ts` browser, `model.ts` pure, `server.ts`), `guests/session.ts`, `submissions/`, `maps.ts`, `audit.ts`, `mail.ts`, `rate-limit.ts`, `log.ts` |
| Shared UI | `web/src/components/` (incl. `photos/` uploader and browser image preparation, `SuggestEditLink.tsx`) |
| Security headers | `web/next.config.ts` (`headers()`), `deploy/Caddyfile` |

## Flows

### Visitor read path

1. Visitor pages are server components. They read through `web/src/lib/data/index.ts`, which only returns
   **approved** places and photos in **active** destinations.
2. Each read is a `"use cache"` function with `cacheLife("minutes")` (categories: `"hours"`) and a cache tag:
   - `places`: lists that span destinations (home, near me, top picks, recent photos)
   - `destination:<slug>`: one destination's list and its place pages
   - `categories` (expired with every public change, because category names show on every place)
3. Pages are prerendered (`generateStaticParams`) and served from cache; places added later render on demand and are
   then cached. `cacheComponents` and `partialPrefetching` are on in `next.config.ts`.
4. Places with photos sort first; photos sort cover first, then by `sort_order`.
5. **Near me** (`/near`): the page ships the approved places; the browser asks for the visitor's location and sorts
   them by distance locally. The location is never sent to the server.
6. **Navigation** uses plain Google Maps URLs (`web/src/lib/maps.ts`), no API key. A route with more than 11 stops is
   split into several links (Google Maps allows 9 waypoints between origin and destination); the plan page and the
   shared-plan page show every part.
7. **Old place URLs** (renamed or merged places): when `getPlace` misses, the place page asks `getPlaceRedirect`, which
   reads `slug_redirects`, and answers with a permanent redirect to the place's current `/<destination>/<slug>`.
8. **Shared plans:** `/p/<token>` reads the plan by its share token on the server (`getSharedPlan`) and shows only
   approved places in active destinations, with notes; it is `noindex` and offers "Save to my plans". The older
   `/plans/shared?stops=...` links still work: at most 20 stops, deduplicated, resolved in one query
   (`getPlacesByRefs`), no notes; stops that are not public are dropped.

### Staff write path

```mermaid
sequenceDiagram
  participant S as Staff (browser)
  participant A as Server action / service
  participant DB as Postgres
  participant C as Next.js cache
  S->>A: submit form
  A->>A: requireStaff() / requireCan(action, { destinationId })
  A->>DB: BEGIN; lock row; validate (zod); write change
  A->>DB: insert audit_log (actor, action, before, after)
  A->>DB: COMMIT
  A->>C: revalidatePublicData(destination slugs) → revalidateTag(places, categories, destination:<slug>)
  C-->>S: next visitor read is fresh
```

- Every staff action goes through `requireCan()` (`web/src/lib/auth/session.ts`), which loads the staff member fresh
  from the database and asks `can()` (`web/src/lib/permissions.ts`). Not allowed → 404, so admin-only pages are not
  advertised.
- `can()` fails closed for destination-scoped actions: a moderator limited to some destinations is refused unless the
  check names the `destinationId` being touched. List pages and menus use `canAnywhere()` / `requireCanAnywhere()`
  ("may they do this in at least one destination") and must then filter their rows by scope.
- The services check permissions themselves, with the destination of the record they touch: the places service takes a
  `StaffActor` and checks `place.edit` (create, update) or `place.approve` (create-approved, approve, reject, hide,
  unhide, re-open, merge, in both destinations) and throws `PlacePermissionError`; the photo service checks
  `photo.approve`, and `place.edit` for staff uploads; the submissions review checks `submission.review`
  (`SubmissionForbiddenError`); staff management functions re-check `staff.manage`.
- Place updates are partial: fields a patch does not mention keep their value.
- `writeAudit()` (`web/src/lib/audit.ts`) runs inside the same transaction as the change.
- The places service (`web/src/lib/places/service.ts`) expires the public cache tags after commit when a change is
  visible to visitors (approve, hide, unhide, merge, edits to approved places, create-and-approve).
- Destination and category admin actions also expire the public tags: a destination change refreshes its own tag (and
  the old slug's on a rename); a category change refreshes every destination, because its name shows on every place.

### Photo pipeline

```mermaid
sequenceDiagram
  participant B as Browser
  participant App as Next.js
  participant S3 as S3 (S3Mock locally)
  participant Q as pg-boss (Postgres)
  participant W as Worker (in Next.js)
  B->>B: "Add a photo" (visitor) or staff place photos page: rights tick; HEIC → JPEG when the browser can decode it, long edge ≤ 2560 px, JPEG 0.85
  B->>App: request upload (place, type, size, rightsConfirmed=true) — visitors: 10 per hour per guest and per IP
  App->>App: submitter from the server (guest session, or staff + can(place.edit, destination)), strict schema
  App->>App: reject unless rightsConfirmed === true, JPEG/PNG/WebP ≤ 15 MB, place not rejected/merged
  App->>App: insert photos row (status pending, rights_confirmed_at) + audit
  App-->>B: presigned PUT for originals/<place>/<photo> (10 min, type + length signed)
  B->>S3: PUT original
  B->>App: confirmPhotoUploaded(photo, submitter) — submitter only
  App->>S3: HEAD: exists, size, type? (else delete + error)
  App->>Q: enqueue photo.process (deduped per photo)
  Q->>W: job (one at a time)
  W->>S3: GET original
  W->>W: sharp: real format JPEG/PNG/WebP, ≤ 40 MP, auto-rotate, strip all metadata, WebP 480/960/1600, placeholder
  W->>S3: PUT processed/<place>/<photo>/<width>.webp (private)
  W->>App: lock photos row, re-read status: write variants, size, placeholder, processed_at (approved → republish to public/; rejected or gone → write nothing, remove new copies)
  Note over App,S3: Staff decision: setPhotoStatus(photo, status, staff), checks can(photo.approve, destination)
  App->>S3: approve: copy processed/ → public/ (row locked), variants = public keys
  App->>S3: back to pending: delete public/ copies, reject: delete public/ + processed/ (original kept)
  App->>App: revalidatePublicData(destination)
```

- Processing never changes `status` and writes only private keys. A photo becomes public only when staff approve it
  (`setPhotoStatus`), which needs a processed photo (`not_processed` otherwise) and copies its variants into `public/`.
  Only an approved photo can be the cover (`setCoverPhoto`; a partial unique index allows one cover per place).
- CloudFront can read only `public/*`, so originals (which may still contain EXIF/GPS) and unapproved variants are never
  public in production.
- The job does the slow image work without a lock, then locks the row and acts on the status at that moment, so a staff
  decision made while the job ran is never overwritten: an approved photo is republished, a pending one stays private,
  and a rejected or deleted one gets nothing written (its new copies are removed). Staff can re-process a photo.
- **Screens:** visitors use "Add a photo" on the place page (`AddPhoto.tsx`, `photo-actions.ts`; caption only, credit and
  source link are staff-only). Staff review pending photos at `/admin/photos` (oldest first, scoped to their
  destinations) and manage a place's photos at `/admin/places/<id>/photos` (upload with credit, edit caption / credit /
  source, approve, reject, back to pending, cover, re-process). Private images are previewed through presigned GET links
  (10 minutes). Details: [domains/photos](domains/photos/data-flow.md).

### Guest sessions and plans

Visitors never sign in. `web/src/lib/guests/session.ts` gives them an anonymous identity:

- `getGuestId()` reads the `wtg_guest` cookie and returns the id only if a matching `guests` row exists. It is
  read-only, so pages and layouts may call it.
- `ensureGuest()` creates the `guests` row and sets the cookie (random v4 UUID, httpOnly, SameSite=Lax, Secure in
  production, one year). It is called only from Server Actions (plan sync, photo upload, suggestions), so browsing alone
  never creates a guest. The cookie is not signed; an unknown id simply counts as no guest.

```mermaid
sequenceDiagram
  participant B as Browser (localStorage wtglg.v2)
  participant A as syncPlansAction
  participant DB as Postgres
  B->>B: edit plan offline-first (v1 data migrated on first load)
  B->>A: 1.5 s after a change: whole plans + deleted ids (retry every 30 s and when back online)
  A->>A: getGuestId(); none and something to write → ensureGuest() (20 new guests per IP per 10 min)
  A->>DB: delete removed plans; upsert each plan only if its updatedAt is newer (last write wins per plan)
  A->>DB: keep only stops whose place is approved in an active destination; new plans get a share token
  A-->>B: the guest's plans as stored (ids owned by another guest are rejected and re-uploaded under new ids)
  B->>B: mergeServerPlans: newer server copies replace local ones; plans only on the server come back
```

- Limits: 50 plans and 50 stops per plan in the browser, names 80 and notes 280 characters; on the server 100 plans per
  guest and 60 plan writes per minute per guest.
- Plan pages: `/plans` and `/plans/<id>` (rename, drag or up/down reorder, notes, distances, one link per route part,
  share, delete). Legacy `pl_*` stops are resolved by `destination/slug` on the first sync.
- Share links are `/p/<token>` (22-character random token), read on the server. Details:
  [domains/trip-plans](domains/trip-plans/data-flow.md), [domains/guest-sessions](domains/guest-sessions/data-flow.md).

### Community submissions and the review queue

```mermaid
sequenceDiagram
  participant V as Visitor
  participant A as Suggest actions
  participant DB as Postgres
  participant S as Staff (/admin/queue)
  V->>A: /suggest (new place) or /suggest/edit?place=<dest>/<slug> (edit or report)
  A->>A: honeypot (suggest forms), validate (zod), pin inside the Philippines box
  A->>A: ensureGuest(); 5 per guest per 24 h (database), 20 per IP per 24 h (memory)
  A->>DB: insert submissions row (pending; new places store match_candidates from findMatches) + audit
  S->>DB: open item (scoped to their destinations): data + duplicate candidates
  alt new place
    S->>DB: approve with overrides → createPlace(approved, community pick) | merge into candidate | reject (note)
  else edit
    S->>DB: approve ticked fields → updatePlace (partial) | reject (note)
  else report
    S->>DB: mark handled (optionally hidePlace) | dismiss (reject, note)
  end
```

- Pins come from "use my location", a typed `lat, lng` or a full Google Maps link. Short links (`maps.app.goo.gl` and
  similar) are refused; the server never fetches a link.
- An edit stores only the fields that differ from the place. A repeat report (same guest, place and reason) returns the
  pending one.
- Approved suggestions are created already approved with `is_community_pick = true` and show a "Community pick" tag;
  their links become identifiers.
- `/admin/queue` has tabs New places / Edits / Reports, a destination filter, a "Show decided" view, and cards linking to
  `/admin/photos` and to staff-created pending places. Reject always needs a note. Details:
  [domains/community-submissions](domains/community-submissions/data-flow.md),
  [domains/moderation](domains/moderation/data-flow.md).

### Staff sign-in (magic link)

```mermaid
sequenceDiagram
  participant U as Person
  participant App as Next.js (better-auth)
  participant DB as Postgres
  participant M as SMTP (Mailpit / SES)
  U->>App: email on /admin/sign-in
  App->>App: per-IP limit (10 per 10 min) and per-address limit (5 per hour), silent
  App->>DB: resolveSignInTarget(email)
  alt staff (invited or active), or ADMIN_EMAIL while no admin exists
    App->>DB: store the token hashed
    App-)M: send link (not awaited, 15 min, single use)
  else not staff / disabled
    App->>App: send nothing
  end
  App-->>U: same message either way
  U->>App: open link
  App->>DB: session create: refuse if disabled; invited → active
```

- Magic link only (better-auth `magicLink` plugin): no passwords, no public sign-up (`disableSignUp`). Every better-auth
  endpoint the app doesn't use is switched off (`disabledPaths` in `web/src/lib/auth/server.ts`); what remains is
  magic-link sign-in and verify, get-session, sign-out, `ok` and `error`.
- Magic-link tokens are stored hashed (`storeToken: "hashed"`), so reading `auth_verifications` yields no usable link.
- Rate limits (`web/src/lib/rate-limit.ts`, in process memory): the sign-in form allows 10 requests per 10 minutes per
  client IP (the first `X-Forwarded-For` value, which Caddy sets) and 5 per hour per address (`web/src/lib/auth/link.ts`).
  Over either limit the form answers as usual and sends nothing.
- Direct calls to the auth API are limited by better-auth's own `rateLimit` (`web/src/lib/auth/server.ts`, per client
  IP, in memory, on in production only): `/sign-in/magic-link` 5 per 10 minutes, `/magic-link/verify` 20 per 10 minutes,
  everything else 60 per minute; over the limit it answers 429.
- Bootstrap: the first sign-in with `ADMIN_EMAIL` creates an active admin, only while there is no admin.
- Disabling a staff member deletes their sessions immediately. A role change or disable that would leave no active admin
  is refused (the admin rows are locked first, so two admins can't demote each other at the same moment).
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
   Candidates are ordered (identifier hits, then name similarity, then distance) before the 50-row cap. Scores ≥ 0.35
   are returned, best first; ≥ 0.75 is exported as `LIKELY_DUPLICATE` but no screen uses it yet. Merged and rejected
   places are ignored.
4. **Humans decide.** Matching only suggests. Staff choose new place, merge, or reject. `mergePlaces()` moves photos,
   identifiers and server plan items to the survivor, redirects the old slug, and marks the source `merged`.
5. **Slugs** are made from the name (a trailing destination name is dropped, since it is already in the URL), unique per
   destination with `-2`, `-3` suffixes. Renaming a published place or merging writes a `slug_redirects` row.

The place page follows `slug_redirects`: an old slug answers with a permanent redirect to the current URL, also across
destinations after a merge. Where staff see the suggestions:

- `/admin/places/new`: a debounced live check (`checkDuplicates` → `findMatches`, top 6) while typing; a candidate that
  shares an identifier is flagged "saving will be refused".
- `/admin/queue/<id>`: a suggested place stores its candidates in `submissions.match_candidates`; each has a
  "Merge into …" button.
- `/admin/places/<id>`: the merge panel searches places by name and confirms what will move.

## Data model

All tables are defined in `web/src/db/schema.ts`. Locations are PostGIS `geometry(Point, 4326)`, cast to geography for
distance queries.

| Group | Tables | Notes |
|---|---|---|
| Staff and auth | `staff_users`, `staff_sessions`, `staff_accounts`, `auth_verifications` | better-auth's model names mapped to these tables. `staff_users` adds `role` (admin, moderator), `status` (invited, active, disabled), `invited_by_id` |
| Permissions | `staff_scopes` | (staff, destination). Empty for everyone today = all destinations |
| Reference data | `destinations`, `categories` | Destinations have `kind` (city, municipality, island, area), province, island group (Luzon, Visayas, Mindanao), country `PH`, centre point, `is_active` |
| Places | `places`, `place_identifiers`, `slug_redirects` | Place `status`: pending, approved, rejected, hidden, merged. Slug unique per destination. `is_community_pick` is set when a community suggestion is approved |
| Photos | `photos` | Status pending, approved, rejected; `variants` (JSON), `rights_confirmed_at` (required), credit, source URL, submitter (guest or staff) |
| Guests and plans | `guests`, `plans`, `plan_items` | One `guests` row per anonymous visitor who wrote something (`last_seen_at` updated on writes). Plans have a unique `share_token`; plan items keep `position` and an optional `note` |
| Intake | `submissions`, `source_imports` | `submissions`: community new places, edits and reports (`kind`, `origin`, `payload`, `guest_id`, `match_candidates`, `status`, `decision_note`). Kind `photo` and origins `staff` / `import` exist but nothing writes them. `source_imports` is **not used yet** (M7) |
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
  guests |o--o{ submissions : submitted
  source_imports |o--o{ submissions : "from (M7)"
```

Indexes worth knowing: GiST on `places.location`; GIN trigram on `places.name_normalized`; `(destination_id, status)`
on places; unique `(destination_id, slug)`; unique `(kind, value_normalized)` on identifiers; partial unique index for
one cover photo per place.

## Key decisions

| Decision | Why |
|---|---|
| One Next.js app for visitors and admin | One deployable, one image, shared domain code |
| Postgres in a container on one Lightsail instance, not RDS | RDS would cost more than the server once the AWS credits end. The app only reads `DATABASE_URL`, so moving later is a config change |
| PostGIS + `pg_trgm` + `unaccent` | Distance queries and fuzzy, accent-insensitive name matching for duplicate detection, inside the database |
| Drizzle ORM, SQL migrations in the repo | SQL-first, typed, handles PostGIS geometry |
| better-auth with magic links, staff only | No passwords to manage; visitors never log in. (The plan named Auth.js; the code uses better-auth) |
| `can()` as the single permission check, with `staff_scopes` | Limiting a moderator to some destinations later means adding rows and a UI. Targeted checks pass the `destinationId` and fail closed without it; menus and list pages use `canAnywhere()` |
| Conservative CSP without a script nonce | A nonce needs per-request rendering, which would give up the static shells of Cache Components |
| One pipeline for every change (service + audit in one transaction) | Identity checks and the audit log always run, whoever makes the change |
| Cache Components with tags, expired after writes | Visitor pages are prerendered and fast; staff see their changes at once |
| Lazy database connection (`web/src/db/index.ts`) and build fallbacks | `next build` works without a database (Docker image build) |
| Presigned uploads direct to S3 | Large files never pass through the small server |
| sharp re-encode to WebP in a background job | Fast mobile images; all metadata (incl. GPS) dropped |
| pg-boss queue inside Postgres, workers in the web process | No extra infrastructure on a 2 GB box |
| Google Maps URLs for navigation and routes | No API key, no billing |
| Offline-first plans: `localStorage` plus background sync, last write wins per plan | Instant edits and offline use; the server copy gives recovery and share links without accounts |
| Anonymous guest cookie, created only on a write | No visitor accounts or personal data; browsing never creates rows |
| Community suggestions in `submissions`; staff places and all photos are moderated by their own `status` | Visitor input needs a copy of the proposed data and a decision record; staff places and photos already carry a pending → approved status, so the queue links to them instead |
| Imports (M7) planned as paste-a-link only, no scraping | Meta's terms forbid scraping and there is no Groups API; the Philippine Data Privacy Act (RA 10173) and copyright rule out copying posts and personal data. Only place facts are kept; the source link is staff-only |
| Caddy for HTTPS; CloudFront only for photos | Automatic certificates with no load balancer; CloudFront's free allowance covers image traffic |
| Lightsail (amd64) instead of EC2 | About half the monthly cost (decided 2026-12-26, see [deployment.md](deployment.md#lightsail-vs-ec2-decision-2026-12-26)). Bundles are x86_64, so images are built amd64 natively on `ubuntu-latest` |
| amd64 images in GHCR; the server pulls the `:production` tag (systemd timer) | No inbound deploy access: port 22 stays closed to the internet and GitHub holds no cloud credentials. The approval gate on the `production` environment controls who can move that tag |
| Server IAM user with an S3-only key in the server `.env` | Lightsail has no instance roles. The key is created by hand, so it never enters Terraform state |

## Security and privacy

- **Photo metadata:** sharp strips EXIF, GPS and ICC from every variant. Originals stay in the private `originals/`
  prefix and processed variants in the private `processed/` prefix; CloudFront serves only `public/*`, which holds copies
  of **approved** photos only. Rejecting deletes the public and processed copies; moving back to pending deletes the
  public copies.
- **Photo rights:** an upload is refused unless the rights box was ticked (`rightsConfirmed === true`), and the time is
  stored. Uploaded photos are `pending` until staff approve them.
- **Photo submitter:** taken from the server (guest cookie or staff actor), never from the request body; the request
  schema is strict and rejects extra keys. Only the submitter can confirm an upload (others get "not found"). Visitors
  can set a caption only; credit and source link are staff-only.
- **Upload limits:** visitors 10 upload requests per hour per guest and per IP (in memory); JPEG, PNG and WebP only
  (the browser converts HEIC to JPEG first when it can), 15 MB max; the presigned URL signs the content type and length and expires
  after 10 minutes; the object is checked again with a HEAD before processing; sharp checks the real format from the
  bytes, limits input to 40 MP, keeps no cache, and the worker runs one job at a time.
- **Admin is not indexed:** the admin layout sets `robots: noindex, nofollow`.
- **Sign-in does not reveal staff:** same response for every address and when rate-limited; the email is sent without
  waiting for SMTP, so response time does not depend on it.
- **Sign-in abuse:** the form allows 10 requests per 10 minutes per client IP and 5 per hour per address
  (`web/src/lib/rate-limit.ts`; in memory, per process). Direct calls to the auth API hit better-auth's `rateLimit` in
  production: `/sign-in/magic-link` 5 and `/magic-link/verify` 20 per 10 minutes per IP. The client IP is the first
  `X-Forwarded-For` value, set by Caddy.
- **Auth surface:** unused better-auth endpoints are disabled (`disabledPaths`); magic-link tokens are stored hashed.
- **Production config fail-fast:** a production server refuses to start when `BETTER_AUTH_SECRET` is shorter than 32
  characters or a known placeholder, or `BETTER_AUTH_URL` is not `https://` (`web/src/lib/auth/config.ts`). A
  `http://localhost` / `http://127.0.0.1` URL marks a local or CI run of the production build, where the dev/CI
  placeholder secrets are allowed. Skipped during `next build`.
- **Server-side checks:** the proxy is only a redirect shortcut; pages and actions re-check the session and permissions,
  loading role and status fresh from the database. `can()` fails closed for scoped moderators without a
  `destinationId`; the places, photo and submission services and staff management check permissions themselves.
- **Last admin:** a role change or disable that would leave no active admin is refused.
- **Logs:** SMTP and sign-in errors are logged by error code only (`errorCode` in `web/src/lib/log.ts`), never the
  message, which can contain the recipient address. Invite emails are awaited, so the admin sees a send failure.
- **Health endpoint:** `/api/health` answers only `{"ok":true}` (200) or `{"ok":false}` (503), no versions or details.
- **HTTP headers:** the app (`web/next.config.ts`) sets HSTS, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` and a conservative Content-Security-Policy
  (`frame-ancestors 'none'`, `base-uri 'self'`, `object-src 'none'`, `form-action 'self'`, `img-src 'self' data: https:`
  plus the photo origin when known at build time), and drops `X-Powered-By`. The CSP has no `script-src`: a nonce would
  need every page rendered per request, which defeats the static shells of Cache Components. `img-src` allows any
  `https:` origin because `PHOTO_PUBLIC_BASE_URL` (the CloudFront domain) is only known at runtime, and sample photos are
  hotlinked from Wikimedia. Caddy (`deploy/Caddyfile`) sends HSTS, nosniff, `X-Frame-Options`, `Referrer-Policy` and
  `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`, and removes the `Server` header.
- **Location stays in the browser:** `/near` sorts places on the device; coordinates are never sent to the server. On
  `/suggest`, "use my location" only fills the pin field; the pin is sent when the visitor submits the suggestion.
- **Guests:** the `wtg_guest` cookie holds only a random id (httpOnly); it is created only by a write. Share tokens are
  random and `/p/<token>` is `noindex` and never shows the guest id.
- **Visitor abuse controls:** suggestions 5 per guest per 24 h (database) and 20 per IP per 24 h (memory), a honeypot
  field on the suggest forms, plan writes 60 per minute per guest, new guests 20 per IP per 10 minutes. No CAPTCHA.
- **No server-side fetching of visitor links:** Google Maps links are parsed for coordinates; short links are refused
  rather than followed.
- **Imports (planned):** paste-a-link only; no scraping, no personal data from posts (RA 10173), source links staff-only.
- **Audit trail:** staff, destination, category, place, photo and submission changes write `audit_log` entries
  (guest actions as actor `guest`); `/admin/places/<id>` shows a place's last 50 entries.
- **Infrastructure:** no inbound deploy path (the server pulls), port 22 reachable only by the Lightsail browser SSH client, a
  server IAM user limited to the two buckets, public access blocked on buckets, encrypted S3, S3
  versioning on the photos bucket (old versions kept 30 days) and the backups bucket (14 days), server `.env` set to
  mode 600 on every deploy. See [deployment.md](deployment.md#security-and-repository-settings).
- **Visitors are anonymous:** there are no visitor accounts or visitor emails; the only visitor identifier is the guest
  cookie id.

## Known limitations

- Place identifiers (Facebook, Instagram, Threads, Google place ID) can be set only when creating a place; the edit form
  shows them read-only.
- Approving a queue item is not fully atomic with the place change: if recording the decision fails after the place
  change committed, the change stays and the submission stays pending.
- Visitors have no "my suggestions" page and get no feedback on their suggestions.
- Paste-a-link imports (M7) are not built.
- Plans: old 8-character plan URLs from before the `wtglg.v2` migration show "Plan not found" (the plan is in My plans
  under a new id); stops of a merged place are often dropped instead of following the merge; no sync across devices.
- Photos: uploads requested but never confirmed are not cleaned up; the server can't decode HEIC (browsers that can't
  either get instructions); the blur-up placeholder is stored but not shown.
- Visitor rate limits other than the per-guest suggestion limit, and the sign-in limits, live in process memory (fine
  for one instance; they reset on restart). No CAPTCHA.
- Moderator destination scopes are enforced by `can()`, but there is no screen to assign them.
- Changing a destination slug breaks old URLs under it (only place slugs have redirects).
- The `photos.blurhash` column holds a tiny WebP data-URL placeholder, not a blurhash string.
- PWA: there is a web app manifest but no service worker yet (not installable offline).
- The CSP does not restrict scripts (see Security and privacy).
- Background jobs run only while the web server runs; there is no separate worker.
