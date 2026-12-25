# Business consent ("Ask the business")

Staff ask a business for permission before listing it. They send a **private preview link** of the draft listing; the business approves it (and picks which photos we may use), suggests changes, uploads its own photos, or says "don't list us". The answer is stored as proof of consent.

wtggrlg is a free trip-planning guide: we don't own, sell or take bookings for the businesses we list. This flow is how we stay on the right side of that.

## Who uses it

| Who | Where | What |
|---|---|---|
| Staff with `place.edit` for the place's destination | Admin place page → "Ask the business" panel | Create a link (pick photos, auto-publish on/off), copy the EN/Filipino message, open Messenger / Instagram / email, see the timeline, withdraw the link, mark follow-ups handled |
| The business (no account) | `/preview/<token>` | See the listing as visitors would, decide, upload photos |
| Reviewers | `/admin/review` | "Business reply" items: suggested changes, photos from the business, approvals that need a human |

## Key decisions (2026-12-26)

- Drafts stay private; nothing from the business's side is published without its consent. With no reply, staff may publish **facts only** (no business photos).
- Only the SHA-256 of the token is stored (plus the last 4 characters as a hint). The raw link is shown to staff once.
- One open link per place: a new link withdraws the previous one (DB partial unique index backs it up).
- Links expire after 30 days.
- "Opened" is recorded from the browser (a server action on mount), so Messenger / link-preview bots don't count.
- Consequences of an answer run **as the staff member who created the link**, with their current permissions. Anything they can no longer do becomes a to-do ("attention") in Review instead of an error for the business.
- Photo permission lives in its own table `photo_permissions` (photo → permission + invite + time) rather than columns on `photos`: each grant carries its proof, and the `photos` table (shared with other work) stays untouched.

## Files

- Data: `web/src/db/schema.ts` (end of file: `business_invites`, `business_invite_photos`, `photo_permissions`; `submission_origin` gained `business`), migration `web/drizzle/0004_business_invites.sql`
- Service: `web/src/lib/invites/` — `service.ts` (create, revoke, preview, open, respond, uploads), `attention.ts` (Review queries), `token.ts`, `schemas.ts` (shared with the client), `messages.ts` (templates, Messenger links), `invites.test.ts`
- Preview page: `web/src/app/preview/[token]/` (`page.tsx`, `PreviewDecision.tsx`, `Confirmation.tsx`, `actions.ts`)
- Admin: `web/src/app/admin/(console)/places/[id]/BusinessInvitePanel.tsx`, `web/src/app/admin/(console)/invites/` (`InviteManager.tsx`, `actions.ts`)
- Review: `web/src/lib/review/index.ts` (type `business`), `web/src/app/admin/(console)/review/page.tsx`
- Styles: `web/src/styles/invites.css`
- `preview` is a reserved destination slug (`web/src/app/admin/_lib/schemas.ts`); `PhotoUploader` got an optional `rightsLabel`.

See [data-flow.md](data-flow.md) and [business-rules.md](business-rules.md).
