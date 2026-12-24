# Guest sessions — architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (today)"]
    LS[("localStorage wtglg.v1<br/>{ guestId, plans }")]
    Store["lib/plans/store.ts<br/>update() mints guestId"]
  end
  subgraph Server["Server (planned M5/M6)"]
    Cookie["lib/guest/ (planned)<br/>signed httpOnly cookie, 1 year"]
    Guests[("guests<br/>id, created_at, last_seen_at")]
    Plans[("plans.guest_id → cascade")]
    Photos[("photos.submitted_by_guest_id → set null")]
    Subs[("submissions.guest_id → set null")]
    Audit[("audit_log actor_type guest")]
  end
  Store <--> LS
  Cookie -.-> Guests
  Guests -.-> Plans
  Guests -.-> Photos
  Guests -.-> Subs
  Guests -.-> Audit
```

Dashed = exists in the schema but nothing writes it yet.

## web

| Component | Path | Responsibility |
|---|---|---|
| Client guest id | `web/src/lib/plans/store.ts` | `State = { guestId, plans }`; `update()` sets `guestId = crypto.randomUUID()` on the first write if missing. The id is never sent to the server |
| `guests` table | `web/src/db/schema.ts` | `id` uuid (random default), `created_at`, `last_seen_at` |
| References | `web/src/db/schema.ts` | `plans.guest_id` (not null, cascade delete), `photos.submitted_by_guest_id` (set null), `submissions.guest_id` (set null) |
| Audit actor | `web/src/lib/audit.ts`, `actor_type` enum in schema | Audit rows can record a `guest` actor (used by `requestPhotoUpload` when `submittedBy.guestId` is given) |
| Photo intake | `web/src/lib/photos/intake.ts` | Accepts `submittedBy: { guestId }` (must be an existing `guests.id`; FK) |
| Planned cookie module | `lib/guest/` (from `docs/plans/mvp-build-plan.md`) | Not created yet |

## External dependencies

None. No auth provider is involved for guests (staff use better-auth; see staff-access).

## Tests

- `web/e2e/visitor.spec.ts` — "plans survive a reload (guest session in this browser)".
- `web/src/lib/photos/intake.test.ts` inserts a `guests` row directly to attribute test uploads.
