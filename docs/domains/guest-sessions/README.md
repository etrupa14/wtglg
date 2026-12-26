# Guest sessions

> Visitors never log in. A guest session is the anonymous identity that lets a returning visitor keep their plans on the server and be credited (and rate-limited) for suggestions and photo uploads. The first time a visitor does something the server must attribute, a `guests` row is created and its random UUID is stored in the httpOnly `wtg_guest` cookie (1 year). Merely browsing never creates a guest. Accounts that "claim" a guest's data are a later step.

## Status

| Ticket | Description | Status |
|---|---|---|
| _(no ticket)_ M5 | Server guest: `guests` row + httpOnly `wtg_guest` cookie (random v4 UUID, 1 year), created lazily on the first attributed write (`ensureGuest`) | ✅ Live |
| _(no ticket)_ M5 | Read-only lookup for pages (`getGuestId`), never sets a cookie | ✅ Live |
| _(no ticket)_ M5 | Trip plans synced to the server under the guest; share token as a recovery path | ✅ Live |
| _(no ticket)_ M6 | Guest id on community submissions (5/day per guest, counted in the database) and photo uploads (10/hour per guest); audit actor `guest` | ✅ Live |
| _(no ticket)_ | `guests.nickname` and `guests.email` (`lib/guests/profile.ts`): optional, unverified, not a login, purged with the guest | ✅ Built 2026-12-27 |
| _(later)_ | Let an account claim the guest's saved plans (suggestions already move on invite, see staff-access) | 📋 Planned |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (server) | `web/src/lib/guests/session.ts`: cookie read/verify and lazy guest creation; called from Server Actions |
| `web` (client) | Nothing to manage: the cookie is httpOnly. The plan store still keeps a vestigial local `guestId` that is never sent |
| Postgres | `guests` table referenced by `plans`, `photos`, `submissions`, `audit_log` actors |

## Docs

- [Architecture](./architecture.md) — the session module, cookie and table
- [Data flow](./data-flow.md) — how a guest is created and used
- [Roles](./roles.md) — guest vs staff
- [Business rules](./business-rules.md) — rules, limits, edge cases, decisions

## Related domains

- [trip-plans](../trip-plans/README.md) — server plans are owned by the guest
- [community-submissions](../community-submissions/README.md) — `submissions.guest_id`, 5 suggestions/day per guest
- [photos](../photos/README.md) — `photos.submitted_by_guest_id`, 10 uploads/hour per guest
- [staff-access](../staff-access/README.md) — staff sign in with accounts; guests never do
