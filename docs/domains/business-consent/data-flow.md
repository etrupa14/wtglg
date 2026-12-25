# Business consent — data flow

## 1. Staff create a link

Admin place page → `createInviteAction` → `createInvite(staff, placeId, { photoIds, autoPublish, baseUrl })`:

1. Lock the place row; check `place.edit`; refuse merged/rejected places.
2. Photos must belong to the place and not be rejected.
3. Revoke any open invite (`business_invite.revoke`, reason "replaced").
4. Insert `business_invites` (token hash, hint, expiry = now + 30 days) and `business_invite_photos` (decision `pending`).
5. Audit `business_invite.create`. Return the link + message templates (EN, Filipino). The base URL is `APP_URL`, else the request's host.

## 2. The business opens it

`/preview/[token]` (dynamic, `connection()`, `noindex`, `no-referrer`, `Cache-Control: no-store`):
- `getPreview(token)`: shape check → hash lookup → constant-time digest compare → state `open | expired | revoked | answered | not_found`. Read-only.
- Open: the listing rendered with the public classes (photo strip with short-lived presigned URLs, tags, details, Maps link) under a "Preview — not public yet" banner, then the decision form.
- The form calls `openedAction` once on mount → `markOpened` (sent → opened, `business_invite.open`).

## 3. The business answers

`respondAction` → `respond(token, input, { ip })`:
1. zod validation (`respondSchema`), IP limit, per-token limit.
2. Transaction: lock invite, check open (an expiry is committed as `expired`), validate photo ids, compute requested changes (only fields that differ), create the `edit` submission (origin `business`) for "changes", store responder + decision + photo decisions, `photo_permissions` = `business_consent` and credit = place name for OK'd photos (approve only), audit `business_invite.approve|changes|decline` (name and role, not contact).
3. After commit, as the creator (`loadActor`):
   - approve: publish OK'd photos (`setPhotoStatus`), unpublish declined ones that were public, `approvePlace` when auto-publish and pending.
   - decline: `hidePlace` when public.
   - Failures → `attention` reasons on the invite.
4. The page shows `Confirmation`; a revalidation refresh re-renders the `answered` state with the same confirmation.

## 4. Uploads from the preview

`requestUploadAction` / `confirmUploadAction` → `requestBusinessPhotoUpload` / `confirmBusinessPhotoUpload`: open invite required, per-token daily limit, then the guest pipeline (`requestGuestPhotoUpload`, guest cookie via `ensureGuest`). The place comes from the invite. The photo is pending, credited to the place, `business_consent`, linked with `uploaded_by_business`. Only the same browser (guest) can confirm.

## 5. Staff follow up

- Review: `listReview` adds `business` items: edit submissions with origin `business`, pending photos with `business_consent`, and invites with non-empty `attention` (from `lib/invites/attention.ts`). `reviewCount` includes the attention count.
- Place page panel: warning when the latest answer is "declined", to-dos with "Mark as handled" (`markInviteHandled`, audit `business_invite.handled`), timeline, earlier links.
