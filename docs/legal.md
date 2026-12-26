# Legal and trust layer

> **Not legal advice — have a Philippine lawyer review before launch.** The public pages were drafted to match what the
> code does as of 2026-12-26; a lawyer should check the Terms, the Privacy policy (RA 10173 and NPC circulars), the
> consent-record retention period and the limitation of liability wording.

Public pages: [`/terms`](../web/src/app/terms/page.tsx), [`/privacy`](../web/src/app/privacy/page.tsx),
[`/removal`](../web/src/app/removal/page.tsx). Shared facts (emails, dates, periods) live in
[`web/src/lib/legal.ts`](../web/src/lib/legal.ts): change them there so the pages agree. All three are linked from the
site footer (`web/src/components/SiteFooter.tsx`), the suggest/report forms (`PublicForm`) and the photo uploader.
`terms`, `privacy` and `removal` are reserved destination slugs (`RESERVED_DESTINATION_SLUGS`).

## Position

wtggrlg is a free community trip-planning tool, run by the project owner (not a registered company). It lists places
from public facts, doesn't own or sell for the businesses, isn't affiliated with them, takes no payment, runs no ads or
trackers, and has no visitor accounts. Photos come from staff, visitors and owners with an "I took this / I have the
right" confirmation; uploaders keep copyright and grant a non-exclusive, royalty-free licence to display/resize/crop in
the service, revocable for new use by a removal request.

## Before launch (blocking)

- [ ] Create and monitor `privacy@wtggrlg.com` and `hello@wtggrlg.com` (TODO in `lib/legal.ts`). Every promise below
      depends on someone reading them.
- [ ] Put the operator's legal name and a Philippine contact address in `LEGAL.operator` (the Privacy policy names the
      personal information controller and DPO).
- [ ] Lawyer review (see the note at the top).
- [ ] Decide who works the Review queue daily so the 3-business-day target is realistic.

## What the policies commit us to

| Commitment | Where stated | In code? |
|---|---|---|
| A person reviews every contribution before it is public | Terms §5 | Yes (submissions, photos) |
| Act on removal requests within **3 business days**; take genuine-looking content down first, check after | Terms §6, /removal | **Process only.** Requests appear first in `/admin/review` with their own chip, but nobody is notified |
| Email the requester when done | /removal | **No.** Staff reply by hand from the shared mailbox (the queue shows a `mailto:` link) |
| An unlisted place stays hidden and isn't listed again unless the owner asks | Terms §6, /removal | **Partly.** `hidePlace` hides it; a new suggestion of the same place shows it only as a duplicate candidate, staff could still approve it |
| A business can withdraw photo/listing consent any time via /removal or email; we remove the photos | Terms §3 | Removal flow yes; the consent flow itself is built separately (`/preview/<token>`) |
| Visitors' IPs only in memory, ≤24 h | Privacy §3 | Yes (`lib/rate-limit.ts`, per process). Staff sessions store IP + user agent (better-auth `staff_sessions`) — stated |
| No visit/access logs | Privacy §3 | Yes as far as checked: Caddy has no `log` directive, Next.js doesn't log requests, CloudFront logging is off. Container logs are json-file 3×10 MB |
| Served photos carry no metadata | Privacy §4 | Yes (`processImage`, tested) |
| Inactive guest ids, their plans, nickname and email deleted after **12 months** without use | Privacy §9 | **Yes** (daily retention job, `lib/jobs/retention.ts`). Viewing plans counts as use (`touchGuest`) |
| Removal-request name/email deleted within **12 months** of closing | Privacy §9, report form | **Yes** (retention job: `payload.requester.name` / `.email` set to null on closed reports; the relationship and the decision stay) |
| Original of a rejected/removed photo deleted within **12 months** (or sooner on request) | Privacy §9, /removal | **Yes** for the 12-month rule (retention job deletes `originals/…`, sets `photos.original_purged_at`, audits `photo.original_purged`). **Not yet** "sooner on request" (follow-up 5) |
| Business consent record kept while the listing/photos are shown **+ 3 years**; preview links expire after 30 days | Privacy §3, §9; Terms §3 | Built by the consent-flow work. The retention job removes the responder's name and contact (and the "From <name>" line of their edit request) once the invite is closed, its place is no longer shown and nothing it gave permission for is public, all for 3 years; the status, role, dates and decisions stay. 3 years is our choice — have the lawyer confirm (prescription periods for claims can be longer) |
| Deleted data gone from backups within **45 days** | Privacy §9 | Yes by config: DB dumps expire after 30 days, +14 days of S3 noncurrent versions; photos bucket noncurrent versions 30 days |
| Data-subject requests answered within 3 business days, finished within 30 days, free | Privacy §10 | Process only (email) |
| Breach notification to NPC and affected people within 72 hours | Privacy §12 | Process only; no runbook yet |
| Big policy changes announced on the site | Terms §9, Privacy §13 | Process only |

## Follow-ups to implement

1. ~~**Retention job**~~ done 2026-12-26: `lib/jobs/retention.ts`, a pg-boss job (`retention.purge`, daily 03:17 UTC, registered in
   `startWorkers()`; it only runs where the workers run, so not with `JOBS_DISABLED=1`). Each step is idempotent, handles
   at most 500 rows a run, and fails independently (the job then fails and pg-boss retries). It:
   - nulls `payload.requester.name` / `email` of closed `report` submissions reviewed more than 12 months ago;
   - nulls `business_invites.responder_name` / `responder_contact` (and rewrites "From <name> (" in the business's edit
     submission) for answered, revoked or expired invites when all of these hold for 3 years (`LEGAL.consentRecordYears`):
     closed that long ago, the place is not approved and was last updated that long ago, and none of the photos the
     invite gave permission for is approved or was updated since. Otherwise it skips. A deleted place already took its
     invites with it (cascade);
   - deletes `guests` unused for 12 months (cascades `plans`/`plan_items`; `submissions.guest_id` and
     `photos.submitted_by_guest_id` become null);
   - deletes the `originals/…` object of photos rejected more than 12 months ago (`photos.updated_at`, which is the
     rejection time as long as nobody edits the photo afterwards) and sets `original_purged_at` so it isn't repeated;
   - removes `pending` photo rows never confirmed (`confirmed_at` null) after 24 hours, with their object.

   **Guest activity (decided 2026-12-26):** `last_seen_at` is bumped on writes (`ensureGuest()`) and when a visitor
   opens their plans (`touchGuest()` in the read-only plan sync, at most one write a day). Viewing plans counts as use.
2. **Notify staff** of new removal requests (SES email to admins), so the 3-day target doesn't depend on someone
   opening the queue.
3. **Reply template** for requesters, or send a "done" email from the decision.
4. **Block re-listing**: a "do not list" flag on a place hidden at the owner's request, enforced in `submitNewPlace`
   match handling and in `approveSubmission`.
5. **Photo takedown purge**: an action that deletes the original (and its S3 versions) for a photographer's takedown,
   instead of keeping it for appeals.
6. ~~Strip metadata from originals~~: done 2026-12-26. `processPhoto` overwrites `originals/` with `cleanOriginal()` (no metadata). The raw upload exists only until the job runs (seconds).
7. **Self-serve "delete my data"** for guests (delete the guest row and clear `wtg_guest`): the cookie is httpOnly, so a
   visitor can't currently tell us their guest id; the policy asks them to identify data by plan link or place and day.
8. **Breach runbook** (who decides, NPC notification template, 72-hour clock).
9. Note: the server follows shortened Google Maps links (`lib/maps-links.ts`), which `docs/architecture.md` still
   describes as refused; the Privacy policy states the current behaviour.

## Removal flow (implemented)

See [community-submissions](domains/community-submissions/business-rules.md) BR-9a/9b and
[photos](domains/photos/business-rules.md) BR-7, BR-17a/b.
