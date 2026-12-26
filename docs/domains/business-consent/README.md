# Business consent ("Ask the business")

Staff ask a business for permission before listing it. They send a **private preview link** of the draft listing; the business approves it (and picks which photos we may use), suggests changes, uploads its own photos, or says "don't list us". The answer is stored as proof of consent.

wtggrlg is a few people keeping a list of good spots: we don't own, sell or take bookings for the businesses we list. This flow is how we stay on the right side of that.

## Two scenarios (`business_invites.kind`, 2026-12-26)

| | **A. Ask first** (`ask_first`, default) | **B. Already published** (`published`) |
|---|---|---|
| When | The place isn't live (pending or hidden) | The place is live (approved, not hidden) |
| Message | "Here's a private preview of how it'd look (nothing's public yet)" | "We really like your place, so we've added it" |
| Preview page | "Preview · Not public yet", "Can we point people to …?" | "Live · Your place is on wtggrlg. Here's how it looks." + link to the live page |
| Approve | Publishes (auto-publish) or waits for staff; Owner verified for owner/manager | Keeps it up; Owner verified for owner/manager |
| Suggest changes / photos | Same in both | Same in both |
| Decline | "Don't list us": hidden as the link's creator (if public), "declined" to-do | **"Take it down"**: hidden at once as the system (no staff needed), Owner verified cleared, "taken_down" to-do in Review, SEO refresh |

Rules: B only for a live place; A refused on a live place (its message would promise "nothing's public yet"). Both are checked in `createInvite` with the place row locked. An A link sent before staff published the place still works (decline then hides it, as before). Messages are **English only** (the Filipino version was removed 2026-12-26).

When the business **approves**, the place becomes **Owner verified** (badge on the public page and cards: "The owner checked this page themselves."). See [Owner verified](data-flow.md#owner-verified).

## Who uses it

| Who | Where | What |
|---|---|---|
| Staff with `place.edit` for the place's destination | Admin place page → "Ask the business" panel | Create a link (scenario "Ask first" / "Already published", pick photos, auto-publish on/off for A), copy the English message, open Messenger / Instagram / email, see the timeline, withdraw the link, mark follow-ups handled |
| The business (no account) | `/preview/<token>` | See the listing as visitors would, decide, upload photos |
| Reviewers | `/admin/review` | "Business reply" items: suggested changes, photos from the business, approvals that need a human |

## Key decisions (2026-12-26)

- Drafts stay private; nothing from the business's side is published without its consent. With no reply, staff may publish **facts only** (no business photos).
- Only the SHA-256 of the token is stored (plus the last 4 characters as a hint). The raw link is shown to staff once.
- One open link per place: a new link withdraws the previous one (DB partial unique index backs it up).
- Links expire after 30 days.
- "Opened" is recorded from the browser (a server action on mount), so Messenger / link-preview bots don't count.
- Consequences of an answer run **as the staff member who created the link**, with their current permissions. Anything they can no longer do becomes a to-do ("attention") in Review instead of an error for the business.
- (2026-12-26) "Owner approves" = the business answers **Approve** on its preview link (any responder role: owner, manager, staff of the business, other; the role is kept on the invite and shown to staff). That sets `places.owner_verified_at` + `owner_verified_invite_id` (the proof). "Suggest changes" doesn't set it. It is cleared when the business later **declines** a new link, when staff **accept the owner's unlisting request** (`owner_unlist` report), or by staff with `place.approve` in the editor. Staff can never turn it on. Withdrawing (revoking) an *open* link does not clear it: that is staff, not the owner.
- (2026-12-26) Messages and the preview page follow the wtggrlg voice: neighbourhood-level (the place's area, else its city), never "the Philippines" or "travellers". `inviteMessages({ kind, placeName, link, days, area })` returns `{ subject, body }` in English; `area` = neighbourhood, else the legacy area text, else the city.
- Photo permission lives in its own table `photo_permissions` (photo → permission + invite + time) rather than columns on `photos`: each grant carries its proof, and the `photos` table (shared with other work) stays untouched.

## Files

- Data: `web/src/db/schema.ts` (end of file: `business_invites`, `business_invite_photos`, `photo_permissions`; `submission_origin` gained `business`), migration `web/drizzle/0004_business_invites.sql`; `business_invites.kind` (enum `business_invite_kind`), migration `web/drizzle/0014_invite_kind.sql`
- Take-down hide: `hidePlaceForBusiness` / `afterPlaceHidden` in `web/src/lib/places/service.ts`
- Service: `web/src/lib/invites/` — `service.ts` (create, revoke, preview, open, respond, uploads), `attention.ts` (Review queries), `token.ts`, `schemas.ts` (shared with the client), `messages.ts` (templates, Messenger links), `invites.test.ts`
- Preview page: `web/src/app/preview/[token]/` (`page.tsx`, `PreviewDecision.tsx`, `Confirmation.tsx`, `actions.ts`)
- Owner verified: `web/src/lib/places/owner-verified.ts` (`setOwnerVerified`, `clearOwnerVerified`), migration `web/drizzle/0011_tag_icons_owner_verified.sql`, badge `OwnerVerifiedBadge` in `web/src/components/PlaceTags.tsx` and on `PlaceCard`, tests `web/src/lib/places/owner-verified.test.ts`
- Admin: `web/src/app/admin/(console)/places/[city]/[place]/BusinessInvitePanel.tsx`, `web/src/app/admin/(console)/invites/` (`InviteManager.tsx`, `actions.ts`)
- Review: `web/src/lib/review/index.ts` (type `business`), `web/src/app/admin/(console)/review/page.tsx`
- Styles: `web/src/styles/invites.css`
- `preview` is a reserved destination slug (`web/src/app/admin/_lib/schemas.ts`); `PhotoUploader` got an optional `rightsLabel`.

See [data-flow.md](data-flow.md) and [business-rules.md](business-rules.md).
