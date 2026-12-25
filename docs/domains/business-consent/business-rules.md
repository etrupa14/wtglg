# Business consent — business rules

| Rule | Where |
|---|---|
| Creating, withdrawing, listing links and marking to-dos handled need `place.edit` for the place's destination | `lib/invites/service.ts` |
| One open (sent/opened) link per place; a new one revokes the old | service + unique index `business_invites_one_active_per_place` |
| Token: 32 random bytes, base64url; only the SHA-256 is stored; shown to staff once | `lib/invites/token.ts` |
| Expiry 30 days; expired / revoked / answered links can't be used again (shown calmly with "Contact us") | `effectiveStatus`, `assertOpen`, preview page |
| Name, role (owner / manager / staff of the business / other) and email-or-phone are required for any answer | `schemas.ts` |
| "Suggest changes" needs at least one changed field; nothing is applied until staff approve the submission | `respond` |
| Photos not ticked are declined; declined photos are never published (a public one goes back to pending) | `respond` |
| Approved photos: `business_consent`, credit = place name when empty (public page shows "Photo: …") | `respond` |
| Auto-publish on: a pending place is published on approval. Off: it waits, with "ready to publish" in Review | `respond` |
| Side effects run as the link's creator; if they lost permission (disabled, rescoped, deleted) the work becomes a to-do in Review | `respond`, `attention.ts` |
| Decline: an approved place is hidden; staff get a "declined" to-do and a strong warning above the publish buttons | `respond`, `InviteManager` |
| Business uploads: rights tick "We own these photos or have the right to share them"; pending until staff approve; not published by approving | `requestBusinessPhotoUpload` |
| Limits (process-local): 10 answers/link/hour, 20 uploads/link/day, 60 preview actions/IP/hour | `LIMITS` |
| Audit: `business_invite.create/open/approve/changes/decline/revoke/upload/handled`; contact details live only on the invite row | service |

## Attention reasons

`ready_to_publish`, `publish_blocked`, `photos_not_ready` (approved photo not processed yet), `photos_need_approval`, `photo_unpublish_failed`, `declined`, `hide_failed`. Cleared by "Mark as handled".

## Known gaps / follow-ups

- Rate limits are per process (fine for the single-instance deploy).
- When a business declines after uploading photos, those uploads stay pending in Review for staff to reject.
- A place that is `hidden` and later approved by the business is not unhidden automatically (`publish_blocked`).
- No email is sent to the business; staff send the message themselves.
- Retention of responder contact details should be added to /privacy (owned by the legal pages work).
