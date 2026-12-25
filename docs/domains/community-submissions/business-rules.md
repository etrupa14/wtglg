# Community submissions — business rules

**BR-1 Every community contribution is held for approval.**
Nothing a guest submits is public until staff decide. Suggestions are stored only as `submissions` rows; the place is created or changed when staff approve. Photos are always created `pending`. Enforced: `web/src/lib/submissions/service.ts`, `createPlace` (refuses `approve` for non-staff), `web/src/lib/photos/intake.ts`.

**BR-2 No login to contribute.**
Guests are identified by an anonymous id in the httpOnly, one-year `wtg_guest` cookie; the `guests` row is created by `ensureGuest()` on the first submit. Enforced: `web/src/lib/guests/session.ts`, `web/src/app/suggest/actions.ts`.

**BR-3 Submissions are rate-limited.**
At most 5 submissions per guest in a rolling 24 h (counted in the database, all kinds) and 20 per client IP in 24 h (in-process limiter: resets on restart, not shared between instances). Limits are checked after validation, so invalid input doesn't count. Message: "You've sent a lot of suggestions today. Please try again tomorrow." Enforced: `LIMITS`, `checkLimits` in `web/src/lib/submissions/service.ts`.

**BR-4 Bots get a fake success.**
A hidden `company` field (honeypot) that is filled makes the action return "Thanks" without storing anything. Enforced: `isBot` in `web/src/app/suggest/actions.ts`.

**BR-5 A new place needs a pin in the Philippines, from what the visitor pastes.**
Accepted: "use my location" coordinates, `lat, lng` text, or a full Google Maps link. Short links (`maps.app.goo.gl`, `goo.gl`, `g.co`, `share.google`) are rejected because reading them would need a server-side fetch, which is never done. The pin must fall in lat 4.5–21.5, lng 116–127.5 and is rounded to 6 decimals. Enforced: `web/src/lib/submissions/location.ts`, `schemas.ts`.

**BR-6 New-place validation.**
Name (≤ 120), an active destination, an existing category, pin, "what makes it good" (10–600), optional area (≤ 120), address (≤ 300), up to 5 links (≤ 300 each, split on whitespace/commas, de-duplicated). Enforced: `newPlaceSchema`, `submitNewPlace`.

**BR-7 Duplicates are suggested at intake.**
`match_candidates` is filled from `findMatches` (name, pin, address, destination, identifiers extracted from the links) so staff see likely duplicates with reasons. Matching suggests; staff decide (approve or merge). Enforced: `submitNewPlace`.

**BR-8 Edits and reports only target approved places.**
`submitEdit` / `submitReport` reload the place and refuse anything not `approved`. An edit keeps only fields that differ from the current values (`name`, `description`, `area`, `address`, `phone`, `website`, `hours`, `tip`, pin); the public form offers name, address, phone, website, hours, description and pin. No difference → rejected with "That's the same as what we already have."

**BR-9 One open report per guest, place and reason.**
A repeat report returns the existing pending one without consuming the limit. `other` needs details. Enforced: `submitReport`.

**BR-9a Removal requests identify the requester.**
`owner_unlist` and `photo_removal` need a name, a valid email and a relationship (owner/manager; photographer/owner/manager for photos), and `photo_removal` needs one approved photo of that place or "all". The form says why (to verify and reply) and links /privacy. Ordinary reports never store these fields even if sent. Dedup for photo requests also compares the chosen photos. Requests are not verified automatically and nothing is hidden until staff act (an unverified claim could otherwise unlist a competitor). Enforced: `reportSchema`, `submitReport`.

**BR-9b Staff actions for removal requests.**
On `/admin/queue/[id]` an owner request has "Hide this place" ticked by default (`approveSubmission(id, staff, { hidePlace: true })` → `hidePlace(…, "Owner asked to be unlisted")`, needs place permission). A photo request lists the place's photos with the named ones ticked; approving calls `setPhotoStatus(photoId, "rejected")` for each ticked photo (needs `photo.approve` for the destination; ids must belong to the report's place), which deletes the served copies at once. An optional note is kept as `decision_note`. Staff reply to the requester by email by hand. In `/admin/review` these show first with the chips "Owner wants it unlisted" / "Photo removal request". Enforced: `approveSubmission`, `lib/review`.

**BR-10 Approved suggestions become community picks.**
Approving a `new_place` with `origin = community` creates the place as approved with `is_community_pick = true` (staff can override), which shows the `community` tag publicly. Enforced: `approveSubmission` in `web/src/lib/submissions/review.ts`, `web/src/lib/data/index.ts`.

**BR-11 Rejecting needs a note.**
`rejectSubmission` requires a 1–500 character note, stored as `decision_note`. Enforced: `decisionNoteSchema`.

**BR-12 Submissions follow their place.**
`submissions.place_id` cascades on place delete; `guest_id` is set null if the guest row is removed, so a submission outlives its submitter. Enforced: `web/src/db/schema.ts`.

**BR-13 Guest actions are audited as guests.**
Every submission writes `submission.create` (`actor_type = guest`) in the same transaction as the insert; decisions write `submission.approve` / `submission.reject` / `submission.merge` as staff.

**BR-14 Visitor text is never trusted as markup.**
Payloads are rendered as text; in the queue only `http(s)` links are clickable. Unknown server errors are logged by error code only, not with the submitted data.

## Edge cases

- Lost cookie = a new guest id (fresh daily allowance per guest, the per-IP cap still applies) and no link to past submissions; they still get reviewed.
- A suggested link that already belongs to another place makes approval fail with `DuplicateIdentifierError`; the queue tells staff to merge into that place instead.
- The place behind an edit or report can be hidden, merged or deleted before review; approving then fails (deleted places cascade-delete their pending submissions).
- `submissions.kind = photo` exists but is unused: guest photos are reviewed on `/admin/photos`.

## Known gaps

- **Approval is not fully atomic with the place change.** The submission row is locked in one transaction, but `createPlace` / `updatePlace` / `hidePlace` commit in their own transactions. If recording the decision fails after the place change committed, the place change stands and the submission stays pending.
- **No "my suggestions" page** and no feedback to the guest on the decision.
- The per-IP limit is process-local (fine for the single-instance deploy).
- Visitors can't suggest photos through `/suggest`; they use "Add a photo" on the place page.
- **Removal-request follow-ups** (promised in /terms and /privacy, not in code; see [docs/legal.md](../../legal.md)): no email to staff when a request arrives, no reply sent to the requester, requester name/email not purged after 12 months, a hidden place can be suggested and approved again (staff see it as a duplicate candidate only), the original of a removed photo stays in storage.
- Multi-photo removal is not atomic: photos rejected before a later failure stay rejected while the submission stays pending.
