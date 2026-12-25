# Source ingestion — business rules

Imports are built (M7). Every rule below is enforced in code unless it says otherwise.

**BR-1 No scraping or automated collection.**
Meta (Facebook, Instagram) and Threads terms forbid automated collection, and there is no Groups API for this use. The app never fetches posts from these platforms — no scrapers, crawlers, headless browsers or bookmarklets that read the page. The single exception is the official Graph API for a business Facebook **Page** (BR-8). Staff paste a link and type the facts. The same applies everywhere: `/suggest` rejects short Google Maps links rather than fetching them.

**BR-2 Paste-a-link only, public posts only.**
Input is the link to a post the staff member can see publicly, plus the place facts they type: name, destination, category, pin, and the place's own Facebook page / Instagram / website / phone. Content from private or closed groups is not imported.

**BR-3 Keep place facts only — no personal data.**
Under the Philippine Data Privacy Act (RA 10173) the poster's and commenters' names, handles, profile links, faces and text are personal data and are **not** stored. `source_imports.raw_text` and `raw_media` stay empty; descriptions are written in staff's own words. A post URL that identifies a person (e.g. a Threads post URL → author handle) is never attached as the place's identifier.

**BR-4 The source link is staff-only.**
`source_imports.url` is kept for review and attribution and shown only in the admin; it is never rendered on public pages.

**BR-5 Respect copyright.**
Captions and photos belong to their authors and are not copied. A photo from a post can be added only with the owner's permission, through the normal photo flow (rights tick, `credit`, `source_url`), and stays `pending` until approved.

**BR-6 Imports go through the review queue.**
An import creates a `pending` submission (`origin = import`, `source_import_id`, `staff_id`, `match_candidates` from `findMatches`); nothing imported is public until a moderator approves or merges it. See [moderation](../moderation/business-rules.md).

**BR-7 Duplicate detection uses platform identifiers.**
Facebook page URLs, Instagram and Threads handles, website domains and phone numbers are normalised canonically; an exact `(kind, value)` hit means "same place". Post, reel, story, share and group URLs don't count as a page identity. Bare `@handle` in text is read as Instagram. Social hosts never count as a website. Enforced: `web/src/lib/identity/identifiers.ts` (tests: `identifiers.test.ts`).

**BR-8 Facebook Pages through the official API only.**
"Fetch details from Facebook" calls only Meta's Graph API at the fixed host `graph.facebook.com`, for a Page link staff pasted, with these fields only: `name, about, category, category_list, location, single_line_address, phone, website, hours, link`. Personal profiles (`/people/...`), groups, posts, photos, reels and shares are refused before any request. No photos, posts, reviews, followers or people's data are requested or stored (RA 10173). The app token is built from `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET`, used server-side with `appsecret_proof`, never logged and never sent to the browser. The result only prefills empty form fields; staff review and edit before anything is saved. Per-staff limit: 30 per hour. Enforced: `lib/imports/facebook.ts` (tests: `facebook.test.ts`).

**BR-9 No photos from Facebook.**
Page photos belong to the business: using them needs its permission (copyright), and Meta rarely grants "Page Public Content Access". Photos are added later through the normal photo flow (rights tick, credit), `pending` until approved.

**BR-10 The same post is imported once.**
The post URL is cleaned (https, no www/m, no fragment, no tracking parameters) and compared. A repeat shows the earlier import and its places; "Import anyway" adds more places to that same import. A repeated place is still caught by the duplicate check and the queue's merge.

## Meta setup (Facebook Page prefill)

The feature is off until these are done; the import form works without it.

1. Create a Meta developer app (type: Business) at developers.facebook.com, owned by the organisation, not a personal account.
2. Complete **business verification** for the business that owns the app (needed for advanced access).
3. Add the **Page Public Metadata Access** feature and submit it for **App Review** (explain: staff look up a business Page's public name, address, phone, website and hours to prefill a listing, one Page at a time, reviewed by a person). Until it is approved Graph answers with a permission error and the form says so.
4. Do **not** request Page Public Content Access (posts and photos): not needed, rarely granted.
5. Put the App ID and App Secret in the server environment only: `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`; optionally `FACEBOOK_GRAPH_VERSION` (default `v23.0`). The buttons also need `FACEBOOK_FETCH_ENABLED=true` (default off since 2026-12-26: places are added by hand for now). Placeholders are in `web/.env.example` and `deploy/.env.example`. Never commit real values; rotate the secret if it leaks.
6. Add the privacy policy and data deletion URLs Meta asks for before going live.

## Edge cases

- A Facebook group post URL (`facebook.com/groups/...`) yields no identifier and can't be fetched; the place's own page link typed by staff does.
- A Threads post link in the Threads box is refused: it would attach the author's handle (BR-3).
- `profile.php?id=` links can be a Page or a person and can't be told apart without asking Facebook; Graph returns an error for people (the app token has no user permissions), which the form shows as "didn't return this page".
- Concurrent imports of the same post are serialised by an advisory lock; there is still no unique index on `source_imports.url`.
- `source_imports.created_by_id` is set null if the staff member is deleted (disable is the normal path, which keeps it).
- Existing import items keep `raw_text` / `raw_media` empty; a pin outside the Philippines or a short Google Maps link is refused like on `/suggest`.

## Open questions

- Should `raw_text` / `raw_media` be dropped from the schema now that they are never used?
- Should `source_imports.url` get a unique index (needs a data check first)?
- Map Facebook's category label to our categories automatically (today it is a hint only).
