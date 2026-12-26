# Business consent — business rules

| Rule | Where |
|---|---|
| Creating, withdrawing, listing links and marking to-dos handled need `place.edit` for the place's destination | `lib/invites/service.ts` |
| Scenario: `published` ("Already published") only when the place is `approved`; `ask_first` only when it isn't (pending or hidden). Refused with `place_unavailable` otherwise. `published` links store `auto_publish = false` | `createInvite` |
| Messages are English only: `inviteMessages` → `{ subject, body }` | `messages.ts` |
| One open (sent/opened) link per place; a new one revokes the old | service + unique index `business_invites_one_active_per_place` |
| Token: 32 random bytes, base64url; only the SHA-256 is stored; shown to staff once | `lib/invites/token.ts` |
| Expiry 30 days; expired / revoked / answered links can't be used again (shown calmly with "Contact us") | `effectiveStatus`, `assertOpen`, preview page |
| Name, role (owner / manager / staff of the business / other) and email-or-phone are required for any answer | `schemas.ts` |
| "Suggest changes" needs at least one changed field; nothing is applied until staff approve the submission | `respond` |
| Photos not ticked are declined; declined photos are never published (a public one goes back to pending) | `respond` |
| Approved photos: `business_consent`, credit = place name when empty (public page shows "Photo: …") | `respond` |
| Photos staff took from the business's socials or website (`photos.source` facebook/instagram/threads/website) become usable for search once approved here: the rule allows them only with `business_consent` (2026-12-26). Source and credit are left as staff set them | `respond`, `isSeoPermittedPhoto` |
| Photos our team adds after an open link was made join it (processed, not rejected; a collaborator's only once approved). Photos left out when the link was made stay out. One that arrives while the page is open isn't in the answer and is left alone (2026-12-27) | `latePhotos`, `getPreview`, `respond` |
| Business uploads get `source = owner_sent` ("Owner sent it") | `requestBusinessPhotoUpload` |
| Auto-publish on: a pending place is published on approval. Off: it waits, with "ready to publish" in Review | `respond` |
| Side effects run as the link's creator; if they lost permission (disabled, rescoped, deleted) the work becomes a to-do in Review | `respond`, `attention.ts` |
| Decline (Ask first): an approved place is hidden; staff get a "declined" to-do and a strong warning above the publish buttons | `respond`, `InviteManager` |
| Take it down (Already published): in the answer's transaction the place is hidden as the **system** (`hidePlaceForBusiness`, audit `place.hide` actor system, no staff permission needed), Owner verified is cleared (`business_take_down`), the invite gets `attention: ["taken_down"]` (Review "Business reply") and audit `business_invite.take_down`. After commit `afterPlaceHidden` revalidates and queues the SEO job (pages, sitemap, IndexNow). Sending it again returns the same answer and writes nothing | `respond`, `lib/places/service.ts` |
| Business uploads: rights tick "We own these photos or have the right to share them"; pending until staff approve; not published by approving | `requestBusinessPhotoUpload` |
| Limits (process-local): 10 answers/link/hour, 20 uploads/link/day, 60 preview actions/IP/hour | `LIMITS` |
| Audit: `business_invite.create/open/approve/changes/decline/take_down/revoke/upload/handled` (`create` and the answer record `kind`); contact details live only on the invite row | service |
| Approve by an **owner or manager** → the place is **Owner verified** (other roles, "staff of business" and "other", record the approval but don't verify; `canOwnerVerify`, 2026-12-26) (`owner_verified_at`, `owner_verified_invite_id`; audit `place.owner_verify`, actor system), in the same transaction as the answer. A later approval moves the date and the invite | `respond`, `setOwnerVerified` |
| Owner verified is cleared (audit `place.owner_unverify` with `reason`) by: a later **decline** (`business_declined`), a **take-down** from an Already published link (`business_take_down`), staff accepting an **owner_unlist** request (`owner_unlist_request`, whether or not they hide the place), staff with `place.approve` switching it off in the editor (`staff`). Staff can't switch it on | `respond`, `approveSubmission`, `updatePlace` |
| The badge is distinct from Author verified: store icon, blue, "Owner verified · The owner checked this page themselves." Admin shows who approved (name, role) and when in the editor, and "Owner verified / Not owner verified" on business replies in Review | `PlaceTags`, `PlaceCard`, `PlaceEditor`, review page |

## Attention reasons

`ready_to_publish`, `publish_blocked`, `photos_not_ready` (approved photo not processed yet), `photos_need_approval`, `photo_unpublish_failed`, `declined`, `hide_failed`, `taken_down` (the business took its live page down; already hidden). Cleared by "Mark as handled".

## Known gaps / follow-ups

- Rate limits are per process (fine for the single-instance deploy).
- When a business declines after uploading photos, those uploads stay pending in Review for staff to reject.
- A place that is `hidden` and later approved by the business is not unhidden automatically (`publish_blocked`).
- No email is sent to the business; staff send the message themselves.
- Retention of responder contact details should be added to /privacy (owned by the legal pages work).
- Since 2026-12-26 only owner/manager approvals set Owner verified (`OWNER_VERIFY_ROLES`). A decline from any role still clears it.
- `places-backup` doesn't save Owner verified (its proof is the invite row, which isn't backed up).
- Merging places doesn't carry Owner verified over to the survivor.
