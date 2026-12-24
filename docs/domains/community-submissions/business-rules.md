# Community submissions — business rules

Rules marked **(planned)** come from `docs/plans/mvp-build-plan.md` and are not enforced in code yet.

**BR-1 Every community contribution is held for approval.**
Nothing a guest submits is public until staff approve it. Today: `createPlace` creates guest places as `pending` and refuses `approve` for non-staff; photos are always created `pending` (`web/src/lib/places/service.ts`, `web/src/lib/photos/intake.ts`). (planned) all guest input goes through a `submissions` row first.

**BR-2 No login to contribute.** (planned)
Guests are identified by an anonymous id in a signed, httpOnly, 1-year cookie; the `guests` row is created lazily on the first write (plan or submission).

**BR-3 Photo uploads require a rights confirmation.**
"I took this photo, or I have the owner's permission to share it" must be literally `true`; otherwise `PhotoIntakeError("rights_required")`. `rights_confirmed_at` is stored; optional credit and source URL. Confirmed photos are still `pending`. Enforced: `requestPhotoUpload`.

**BR-4 Submissions are rate-limited per guest.** (planned)
Limits are not yet defined. Note there is no shared rate-limit store yet; the only throttle in the codebase is the in-process staff sign-in throttle (`web/src/lib/auth/link.ts`), which would not hold across instances.

**BR-5 Duplicates are suggested at intake.** (planned)
`match_candidates` is filled from `findMatches` when the submission is created so the moderator sees likely duplicates with reasons. Matching suggests; humans decide.

**BR-6 One queue for every origin.** (planned)
`origin = community` submissions sit in the same queue as staff and import submissions (`submissions.origin`).

**BR-7 Submissions follow their place.**
`submissions.place_id` cascades on place delete; `guest_id` is set null if the guest row is removed, so a submission outlives its submitter. Enforced: `web/src/db/schema.ts`.

**BR-8 Guest actions are audited as guests.** (partly existing)
`writeAudit` supports `actor.type = "guest"`; `requestPhotoUpload` already audits `photo.upload_requested` with the guest id.

## Edge cases

- Lost cookie = lost link to past submissions; the submissions themselves still get reviewed.
- A guest suggestion that matches an existing place by identifier would fail `createPlace` with `DuplicateIdentifierError`; the planned flow should offer merge/attach instead.
- `submissions.place_id` cascade means deleting a place also deletes its pending edits/reports/photos submissions.

## Open questions

- Can guests suggest edits to existing places in the MVP, or only new places and photos? (plan §7 Q2)
- Rate-limit numbers and store (per guest id, per IP, per destination?).
- Spam/abuse protection beyond rate limits (captcha, honeypot)?
- Does a guest need any feedback on the decision (e.g. a "my submissions" list keyed by guest id)?
