# Business consent — data flow

## 1. Staff create a link

Admin place page → `createInviteAction` → `createInvite(staff, placeId, { kind, photoIds, autoPublish, baseUrl })`:

1. Lock the place row; check `place.edit`; refuse merged/rejected places; check the scenario fits (`published` only when approved, `ask_first` only when not).
2. Photos must belong to the place and not be rejected.
3. Revoke any open invite (`business_invite.revoke`, reason "replaced").
4. Insert `business_invites` (token hash, hint, expiry = now + 30 days) and `business_invite_photos` (decision `pending`).
5. Audit `business_invite.create` (with `kind`). Return the link + the English message for the scenario (`{ subject, body }`). The base URL is `APP_URL`, else the request's host.

## 2. The business opens it

`/preview/[token]` (dynamic, `connection()`, `noindex`, `no-referrer`, `Cache-Control: no-store`):
- `getPreview(token)`: shape check → hash lookup → constant-time digest compare → state `open | expired | revoked | answered | not_found`. Read-only.
- Open: the listing rendered with the public classes (photo strip with short-lived presigned URLs, tags, details, Maps link) under a "Preview — not public yet" banner (Ask first) or a "Live — Your place is on wtggrlg. Here's how it looks." banner with a link to the live page (Already published, `liveUrl`), then the decision form (B: Looks good / Suggest changes / Take it down).
- The form calls `openedAction` once on mount → `markOpened` (sent → opened, `business_invite.open`).

## 3. The business answers

`respondAction` → `respond(token, input, { ip })`:
1. zod validation (`respondSchema`), IP limit, per-token limit.
2. Transaction: lock invite, check open (an expiry is committed as `expired`), validate photo ids, compute requested changes (only fields that differ), create the `edit` submission (origin `business`) for "changes", store responder + decision + photo decisions, `photo_permissions` = `business_consent` and credit = place name for OK'd photos (approve only), audit `business_invite.approve|changes|decline` (name and role, not contact).
3. After commit, as the creator (`loadActor`):
   - approve: publish OK'd photos (`setPhotoStatus`), unpublish declined ones that were public, `approvePlace` when auto-publish and pending.
   - decline (Ask first): `hidePlace` when public, as the creator; failure → `hide_failed`.
   - take it down (Already published): already hidden inside the transaction (`hidePlaceForBusiness`, system); after commit `afterPlaceHidden` (revalidate + `enqueueSeoRefresh`). A repeat answer on the declined link returns early with the same result.
   - (inside the answer's transaction) approve → `setOwnerVerified`; decline → `clearOwnerVerified(..., "business_declined")`; then public data is revalidated when the place is public.
   - Failures → `attention` reasons on the invite.
4. The page shows `Confirmation`; a revalidation refresh re-renders the `answered` state with the same confirmation.

## 4. Uploads from the preview

`requestUploadAction` / `confirmUploadAction` → `requestBusinessPhotoUpload` / `confirmBusinessPhotoUpload`: open invite required, per-token daily limit, then the guest pipeline (`requestGuestPhotoUpload`, guest cookie via `ensureGuest`). The place comes from the invite. The photo is pending, credited to the place, `business_consent`, linked with `uploaded_by_business`. Only the same browser (guest) can confirm.

## 5. Staff follow up

- Review: `listReview` adds `business` items: edit submissions with origin `business`, pending photos with `business_consent`, and invites with non-empty `attention` (from `lib/invites/attention.ts`). `reviewCount` includes the attention count.
- Place page panel: warning when the latest answer is "declined", to-dos with "Mark as handled" (`markInviteHandled`, audit `business_invite.handled`), timeline, earlier links.

## Owner verified

1. **Set**: the business answers Approve → in `respond`'s transaction, `setOwnerVerified(tx, placeId, inviteId, system)` stamps `places.owner_verified_at = now()` and `owner_verified_invite_id`, audit `place.owner_verify` (no contact details). After commit, `revalidatePublicData` for the place's city when it is public.
2. **Shown**: `queryPublicPlaces` → `Place.ownerVerifiedAt` → `OwnerVerifiedBadge` on the place page (under Author verified) and "Owner verified" (store icon, tooltip "The owner checked this page themselves.") under the name on `PlaceCard`. Admin: Highlights switch with "Approved by {name}, {role} on {date}" (`getPlaceDetail` reads name/role from the invite) and a status line on business replies in Review (`listReview` / `listInviteAttention` carry `ownerVerified`).
3. **Cleared** (`clearOwnerVerified`, audit `place.owner_unverify` + reason, no-op when already clear):
   - the business declines a later link (`respond`, reason `business_declined`, actor system);
   - staff accept an `owner_unlist` report (`approveSubmission`, reason `owner_unlist_request`, actor the reviewer);
   - staff with `place.approve` switch it off in the editor (`updatePlace` `{ ownerVerified: false }`, reason `staff`).

## Invite states

| Status | Ask first | Already published |
|---|---|---|
| `sent` → `opened` | Link created → opened in a browser | Same |
| `approved` | Consent recorded; place published (auto) or "ready to publish"; Owner verified for owner/manager | Consent recorded; place stays live; Owner verified for owner/manager |
| `changes_requested` | Edit submission in Review | Same; the page stays up meanwhile |
| `declined` | "Don't list us": hidden if public, "declined" to-do | "Take it down": hidden at once, Owner verified cleared, "taken_down" to-do, SEO refresh; repeating it is a no-op |
| `revoked` / `expired` | Closed calmly ("Contact us") | Same |
