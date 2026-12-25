# Guest sessions — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | Visitors never log in; all visitor features work anonymously. | No auth on visitor routes; staff-only auth | Product decision (`docs/plans/mvp-build-plan.md`) |
| BR-2 | A guest is created on the first attributed write (save a plan to the server, suggest/edit/report, upload a photo), never on a visit or page render. | `ensureGuest()` called only from Server Actions; pages use read-only `getGuestId()` | No rows for drive-by visitors; cookies can't be set while rendering |
| BR-3 | The guest cookie `wtg_guest` holds only a random v4 UUID (the `guests.id`): httpOnly, SameSite=Lax, Secure in production, path `/`, 1 year. It is not signed; it is unguessable and only valid if a `guests` row with that id exists. | `web/src/lib/guests/session.ts` | Simple and enough for anonymous ownership |
| BR-4 | The server never trusts a guest id from the client (form fields, action arguments, localStorage); it always comes from the cookie. | `syncPlansAction`, `photo-actions.ts`, `suggest/actions.ts` | Ownership and rate limits can't be spoofed by editing a request |
| BR-5 | A cookie that is malformed or points at no `guests` row is ignored; `ensureGuest()` then creates a fresh guest and overwrites the cookie. | `lookup` in `session.ts` | — |
| BR-6 | `last_seen_at` is updated each time `ensureGuest()` finds an existing guest (attributed writes), and when the visitor opens their plans (`touchGuest()`, at most once a day). | `ensureGuest()`, `touchGuest()` in `web/src/lib/guests/session.ts`; called from `syncPlansAction` | Basis for the 12-month inactivity purge (`lib/jobs/retention.ts`) |
| BR-7 | Per-guest limits: plan writes 60/min (process-local), photo upload requests 10/hour (process-local), community submissions 5 per rolling 24 h (counted in the database, so it survives restarts; invalid attempts don't count). | `writeLimiter` in `lib/plans/server.ts`; `perGuest` in `photo-actions.ts`; `checkLimits` in `lib/submissions/service.ts` | Abuse limits without accounts |
| BR-8 | Per-IP limits back up the guest limits, because clearing cookies mints a new guest: new guests from plan sync 20 per 10 min, photo upload requests 10/hour, submissions 20/day. IP = first `x-forwarded-for` value set by Caddy. All process-local. | `newGuestLimiter`, `perIp`, `ipLimiter`; `clientIp` in `lib/rate-limit.ts` | A cookie-clearing bot still hits the IP cap |
| BR-9 | Honeypot hits (hidden `company` field) on the suggest-a-place and suggest-an-edit forms return "thanks" before any guest is created. The report form has no honeypot. | `isBot` in `web/src/app/suggest/actions.ts` | Bots don't create guest rows |
| BR-10 | Deleting a guest deletes their plans; their photos and submissions stay but lose attribution. | FKs in `web/src/db/schema.ts`: `plans.guest_id` cascade; `photos.submitted_by_guest_id` and `submissions.guest_id` set null | Keep moderated content when a guest is purged |
| BR-11 | Only the guest who requested a photo upload can confirm it. | `confirmPhotoUploaded(photoId, { guestId })` | Nobody can publish someone else's pending upload |
| BR-12 | A plan's share link (`/p/<token>`) works without the cookie and doubles as a recovery path if the cookie is lost; it never exposes the guest id. | `getSharedPlan` | — |
| BR-13 | Guest actions are audited with actor type `guest` (id = guest id); staff see "a visitor", never an identity. | `writeAudit` calls in submissions and photo intake; admin place history | Accountability without personal data |
| BR-14 | When accounts arrive, a login claims the guest's plans. | Not implemented | Plan ("Later") |

## Edge cases

- **Multiple devices / browsers** each get a separate guest with separate plans; there is no merging.
- **Private browsing** loses the cookie when the window closes; local plans go with it.
- **Cookie cleared, localStorage kept:** the next plan write creates a new guest; plans owned by the old guest come back as `rejected` and are re-uploaded under new ids (new share tokens). The old guest's rows stay until purged.
- **Cookie cleared in a busy shared network:** per-IP caps apply to everyone behind that address (e.g. shared Wi-Fi).
- **Process-local limits** reset on restart and aren't shared between instances; only the 5/day submission limit is durable.
- **No retention yet:** guests and their plans are kept indefinitely.
- **The local `guestId` in `wtglg.v2`** is a leftover of the browser-only design; it is not sent anywhere.

## Open questions

- Retention: done — guests inactive 12 months are purged daily with their plans (decided 2026-12-26).
- Cookie consent / privacy notice for a 1-year identifier cookie?
- Move the process-local limits to a shared store if the app runs on more than one instance?
