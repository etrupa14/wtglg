# Guest sessions

> Visitors never log in. A guest session is the anonymous identity that lets a returning visitor keep their plans (and, later, be credited for submissions and photos) on the same device, with an upgrade path where a future account "claims" the guest's data. Today the guest is a random id in the browser's localStorage; the planned server-side session (signed cookie + `guests` row) is M5.

## Status

| Ticket | Description | Status |
|---|---|---|
| _(no ticket)_ | Browser-only guest: random `guestId` in localStorage `wtglg.v1`, created on first plan write; plans survive reloads and restarts | ✅ Live |
| _(no ticket)_ M5 | Signed, httpOnly, 1-year cookie with a guest UUID; `guests` row created lazily on first write | 📋 Planned (`guests` table exists, unused) |
| _(no ticket)_ M5 | Share link as a recovery path if the cookie is lost | 📋 Planned |
| _(no ticket)_ M6 | Guest id on community submissions and photo uploads, per-guest rate limits | 📋 Planned (columns exist) |
| _(later)_ | Accounts claim guest plans | 📋 Planned |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (client) | Creates and stores the guest id with the plans in localStorage |
| `web` (server, planned) | Cookie issue/verify (`lib/guest/` in the plan), `guests` rows |
| Postgres | `guests` table referenced by `plans`, `photos`, `submissions` |

## Docs

- [Architecture](./architecture.md) — where the guest id lives today and the planned pieces
- [Data flow](./data-flow.md) — how the id is created and (later) used
- [Roles](./roles.md) — guest vs staff
- [Business rules](./business-rules.md) — rules, edge cases, decisions

## Related domains

- [trip-plans](../trip-plans/README.md) — the only consumer today
- [community-submissions](../community-submissions/README.md) — `submissions.guest_id`, rate limits per guest
- [photos](../photos/README.md) — `photos.submitted_by_guest_id`
- [staff-access](../staff-access/README.md) — staff sign in with accounts; guests never do
