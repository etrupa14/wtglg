# Guest sessions — architecture

```mermaid
flowchart LR
  subgraph Browser
    Cookie[("cookie wtg_guest<br/>httpOnly, SameSite=Lax,<br/>Secure in prod, 1 year")]
  end
  subgraph Server["web (Server Actions)"]
    Sess["lib/guests/session.ts<br/>getGuestId (read-only)<br/>ensureGuest (create + cookie)"]
    PlanA["app/plans/actions.ts<br/>syncPlansAction"]
    PhotoA["app/[city]/[place]/photo-actions.ts<br/>requestPhotoUpload, confirmPhotoUpload"]
    SugA["app/suggest/actions.ts<br/>suggestPlace, suggestEdit, reportPlace"]
  end
  Guests[("guests<br/>id, created_at, last_seen_at")]
  Plans[("plans.guest_id → cascade")]
  Photos[("photos.submitted_by_guest_id → set null")]
  Subs[("submissions.guest_id → set null")]
  Audit[("audit_log actor_type guest")]

  Cookie --> Sess
  PlanA --> Sess
  PhotoA --> Sess
  SugA --> Sess
  Sess --> Guests
  Guests --> Plans
  Guests --> Photos
  Guests --> Subs
  Guests --> Audit
```

## web

| Component | Path | Responsibility |
|---|---|---|
| Guest session | `web/src/lib/guests/session.ts` | `GUEST_COOKIE = "wtg_guest"`. `getGuestId()`: reads the cookie, checks it is a v4 UUID and an existing `guests.id`, returns it or null; never writes (safe in pages and layouts). `ensureGuest()`: returns the existing guest (updating `last_seen_at`) or inserts a `guests` row and sets the cookie (httpOnly, `sameSite: "lax"`, `secure` in production, path `/`, 1 year). Server Actions / Route Handlers only |
| Plans sync | `web/src/app/plans/actions.ts` | Read-only syncs use `getGuestId()`; a sync with writes calls `ensureGuest()` after a per-IP cap on new guests (20 per 10 min) |
| Photo upload | `web/src/app/[city]/[place]/photo-actions.ts` | `requestPhotoUpload`: per-IP limit (10/hour), `ensureGuest()`, per-guest limit (10/hour), then `requestGuestPhotoUpload(input, guestId)`. `confirmPhotoUpload`: `ensureGuest()` then `confirmPhotoUploaded(photoId, { guestId })` — only the requesting guest can confirm |
| Suggestions | `web/src/app/suggest/actions.ts`, `web/src/lib/submissions/service.ts` | `ensureGuest()` after the honeypot check (bots never create a guest); `checkLimits` counts the guest's submissions in the last 24 h in the database (max 5) plus a process-local per-IP limit (20/day); `writeAudit` with actor `{ type: "guest" }` |
| `guests` table | `web/src/db/schema.ts` | `id` uuid (random default), `created_at`, `last_seen_at` |
| References | `web/src/db/schema.ts` | `plans.guest_id` (not null, cascade delete), `photos.submitted_by_guest_id` (set null), `submissions.guest_id` (set null) |
| Audit actor | `web/src/lib/audit.ts`, `actor_type` enum in schema | Guest-created submissions and photos are audited with actor type `guest`; the admin place history shows them as "a visitor" |
| Rate limiter | `web/src/lib/rate-limit.ts` | Process-local sliding window (`createRateLimiter`), `clientIp` from the first `x-forwarded-for` value set by Caddy. Resets on restart; not shared between instances |
| Vestigial local id | `web/src/lib/plans/store.ts` | `State.guestId` in localStorage `wtglg.v2` is still minted on the first plan write but is never sent or trusted |

## External dependencies

None. No auth provider is involved for guests (staff use better-auth; see staff-access).

## Tests

- `web/src/lib/plans/server.test.ts` — plans are scoped to the guest; another guest's plan id is rejected; shared plans expose no guest identity.
- `web/src/lib/submissions/submissions.test.ts` — 5 a day per guest (invalid attempts not counted), 20 a day per address across guests.
- `web/src/lib/photos/intake.test.ts` — inserts a `guests` row to attribute uploads; only the requesting guest can confirm.
- `web/src/lib/rate-limit.test.ts` — sliding window and key eviction.
- `web/e2e/visitor.spec.ts` — "plans survive a reload (guest session in this browser)".
- No unit test for `session.ts` itself (it needs Next's `cookies()`).
