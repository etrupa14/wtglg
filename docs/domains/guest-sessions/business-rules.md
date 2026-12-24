# Guest sessions — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | Visitors never log in; all visitor features work anonymously. | No auth on visitor routes; staff-only auth | Product decision (`docs/plans/mvp-build-plan.md`) |
| BR-2 | A guest id is a random UUID created on the first write, not on first visit. | `update()` in `web/src/lib/plans/store.ts` (today); plan says `guests` row is created lazily on first write | Avoid rows for drive-by visitors |
| BR-3 | Today the guest id and plans live together in localStorage key `wtglg.v1`, per browser and origin. | `web/src/lib/plans/store.ts` | Interim until M5 |
| BR-4 | (Planned) The server guest is a signed, httpOnly, 1-year cookie holding a random UUID. | Not implemented (`lib/guest/` planned) | Plan, "Guest sessions" |
| BR-5 | Deleting a guest deletes their plans; their photos and submissions stay but lose attribution. | FKs in `web/src/db/schema.ts`: `plans.guest_id` cascade; `photos.submitted_by_guest_id` and `submissions.guest_id` set null | Keep moderated content when a guest is purged |
| BR-6 | A plan's share link doubles as a recovery path if the cookie (or local data) is lost. | Today: query-string share link (`shareUrl`); planned: `plans.share_token` | Plan |
| BR-7 | When accounts arrive, a login claims the guest's plans. | Not implemented | Plan ("Later") |

## Edge cases

- **Client id is not trusted and not sent anywhere.** When server sync arrives, the server should issue its own id (cookie) rather than trust the localStorage `guestId`; the local one can at most be a hint for merging.
- **Guest-attributed photo uploads currently need a `guests` row** that nothing in the app creates (only tests insert one), so guest uploads aren't possible end to end yet.
- **Multiple devices / browsers** each get a separate guest with separate plans; there is no merging.
- **Private browsing** loses the guest when the window closes.
- **`last_seen_at`** exists but nothing updates it.
- **Cleared site data** mints a new guest id on the next write; the old plans are gone.

## Open questions

- Upload localStorage plans to the server on first M5 visit, and how to resolve legacy `pl_*` items (see [trip-plans](../trip-plans/business-rules.md))?
- Retention: purge guests by `last_seen_at`?
- Cookie consent / privacy notice for a 1-year identifier cookie?
