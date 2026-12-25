# Places — the staff place editor and tags

Owner decisions (2026-12-26): places are added **by hand** for now (no screenshot/AI reading, no auto-fetch); the old form "felt bad", so it was rebuilt to feel like the best listing editors (Airbnb host listing, Google Business Profile, Booking.com extranet): calm, fast, mobile-first, easy to work through many places. Tags were added for filtering and, later, search/RAG.

Code: `web/src/app/admin/(console)/places/PlaceEditor.tsx` (the form), `PlaceFields.tsx` (inputs, chips, switches), `web/src/styles/place-form.css` (`pf-*`). Used by `/admin/places/new` (mode `add`) and `/admin/places/<id>` (mode `edit`).

## Layout

One column of cards (max 720 px), labels above inputs, 52 px inputs, 44 px chips:

| Card | Fields | Notes |
|---|---|---|
| Facebook page (add only) | Facebook page link (optional) | Checked when the box loses focus (`checkFacebookPage`): "Checking…", "Not added yet.", the Page-link message as a field error, or **"Already added: <name>"** (linked when the staff member can open it). "Already added" disables both save buttons. "Fill from Facebook" only when `FACEBOOK_FETCH_ENABLED=true`. |
| Basics | Name, City (add only), Category (chips, pick one; changing it with tags that won't apply shows "Changing category removes: X, Y"), Location, Area, Street address | Name, city, category and location are required; the rest say "Optional". Location shows a pin preview ("9.78690, 126.15630 · Open in Google Maps") as soon as a pin can be read; a short link (maps.app.goo.gl) is read on the server ("Reading the link…"). A `/maps/place/<Name>/` link offers **"Use name from Google Maps: <Name>"** while Name is empty. Add mode shows "Possible duplicate" / "Already added" here (live, debounced). |
| About | Description (counter `n / 2000`), Local tip (counter `n / 300`) | Counters turn amber past 90 %, red past the limit. |
| Tags | Good for, Vibe, Practical, Price, then the category's own group (fades in when the category chip changes, with a small category pill) | Toggle chips (`aria-pressed`). Each group shows a count of picked tags. Price is a segmented control (₱ / ₱₱ / ₱₱₱ with Budget / Mid-range / Splurge; tap the picked one to clear). Practical shows 4 chips (plus any picked) and "Show all 8". No category yet: "Pick a category above to see its own tags". One hidden input `tags` with the tags shown for the chosen category; picks in hidden groups are remembered (switching back restores them) but not sent. |
| Contact & hours | Phone, Website, Opening hours; Facebook page read-only (edit only) | `updatePlace` can't change identifiers (BR-18), so the edit form shows the saved page link or "None saved". |
| Highlights | Hidden gem, Community pick, Author verified | Full-width rows with switches. Author verified ("I've been here and checked the details.", check-seal icon) shows "Verified by <name> on <date>" (saved) or "Verified by you, today, when you save."; disabled with "Only staff who can publish in this city can verify" (or "Choose a city first" on add) without `place.approve`. |
| Action bar | Add: "Publish" (only for a city where the staff member has `place.approve`) + "Save as draft". Edit: "Save changes" (disabled until something changed) | Sticks to the bottom of the screen; full-width stacked buttons on phones. Shows the form error, the "already a place" blocker, or "Unsaved changes" / "No changes" (edit). Pressed button shows "Saving…" / "Publishing…". |

## Behaviour

- **Keyboard**: Enter in a one-line field moves to the next field (one stop per chip group). At the last field it submits with the safe button (Save as draft / Save changes), never Publish. Enter in Description adds a line.
- **Errors**: server field errors show under their field with `aria-invalid` and `aria-describedby`; after a failed save focus moves to the first invalid field (`ActionForm`). A field's error disappears as soon as it is edited. Coordinate errors are shown under Location.
- **Unsaved changes**: while the form differs from what was loaded (values, tags, or a typed Facebook link), closing/reloading the tab asks the browser's "Leave site?" and clicking a link in the app asks "You have unsaved changes. Leave without saving?". The browser Back button is not intercepted. After a save the edit page re-mounts the form (keyed on `updated_at`), so it starts clean.
- **Values are controlled** (React state), so a failed save never wipes what was typed.
- **Facebook flag off (default)**: no "Fill from Facebook" (add), no "Refetch from Facebook" (edit), no "Fetch details from Facebook" (imports); the server actions refuse too. With it on, add fills **empty** fields only and marks them "From Facebook"; refetch replaces changed fields and marks them.

## Tags

Owner decision (2026-12-26): the first tags (parking, small, commercial…) were "so common". Tags now take a **purist's** view: who the place is for, how it feels, practical facts, price, and per category what a connoisseur checks (artisan or chain coffee?).

### Taxonomy (slugs are stable; labels can be renamed in Settings → Tags)

| Group (slug) | Applies to | Tags (slug) |
|---|---|---|
| Good for (`good-for`) | every category | Date night `date-night`, Solo `solo`, Barkada `barkada`, Family with kids `family-with-kids`, Work / study `work-study`, Pets welcome `pet-friendly` |
| Vibe (`vibe`) | every category | Intimate `intimate`, Cozy `cozy`, Quiet `quiet`, Lively `lively`, Playful `playful`, Aesthetic / photo spot `aesthetic`, Hole-in-the-wall `hole-in-the-wall`, Local favourite `local-favourite` |
| Practical (`practical`) | every category | Parking `parking`, Aircon `aircon`, Wi-Fi `wifi`, Power outlets `power-outlets`, Open late `open-late`, Cash only `cash-only`, Reservations `reservations`, Wheelchair access `wheelchair-access` |
| Price (`price`), **pick one** | every category | ₱ · Budget `price-budget`, ₱₱ · Mid-range `price-mid`, ₱₱₱ · Splurge `price-splurge` |
| Coffee & craft (`coffee-craft`) | Café | Specialty coffee `specialty-coffee`, Roasts in-house `roasts-in-house`, Single origin `single-origin`, Pour-over / filter `pour-over`, Espresso bar `espresso-bar`, Local beans `local-beans`, Matcha & tea `matcha-tea`, Baked in-house `baked-in-house`, Chain `chain` |
| Kitchen (`kitchen`) | Food | Homegrown / family-run `homegrown`, Chef-driven `chef-driven`, Filipino heritage `filipino-heritage`, Regional specialty `regional-specialty`, Street food `street-food`, Farm-to-table `farm-to-table`, Vegetarian-friendly `vegetarian-friendly`, Halal `halal`, Eat-all-you-can `eat-all-you-can`, + Chain (shared) |
| Drinks (`drinks`) | Bar | Craft cocktails `craft-cocktails`, Craft beer `craft-beer`, Natural wine `natural-wine`, Speakeasy `speakeasy`, Live music `live-music`, Rooftop `rooftop`, Videoke `videoke` |
| Outdoors (`outdoors`) | Beach, Nature, Island tour, Viewpoint | Uncrowded `uncrowded`, Snorkelling `snorkelling`, Surf `surf`, Sunset view `sunset-view`, Camping `camping`, Hike required `hike-required`, Entrance fee `entrance-fee`, Boat access only `boat-access-only` |
| Stay type (`stay-type`) | Stay | Boutique `boutique`, Homestay `homestay`, Hostel `hostel`, Glamping `glamping`, Beachfront `beachfront`, Eco-stay `eco-stay` |

Sights and Shopping have no group of their own. **Chain** is one tag (home group Coffee & craft, `also_in_group_ids` = Kitchen), so it applies to Café and Food and filters across both.

### Data and rules

- Tables: `tag_groups` (slug, label, sort order, `single`, `category_ids`) and `tags` (`group_id`, `also_in_group_ids`, `sort_order` within the group, `active`), migration `0005_tag_groups`. Rules BR-20..20d in [business-rules.md](./business-rules.md).
- Seed (`npm run db:seed`, idempotent): inserts missing groups and tags by slug and leaves existing rows alone (admin edits win). Once, while the old `amenities`/`size` groups exist, it converts the first list: parking → Practical, pet-friendly → Good for as "Pets welcome", intimate → the new Vibe order; places' `community` → `local-favourite`, `commercial` → `chain` (Café/Food places only), `small` dropped; then the old tags and groups are deleted.
- Service: `createPlace` / `updatePlace` take `tagSlugs` (+ `authorVerified`); validation errors are `TagValidationError`, shown under Tags ("Check the tags."). Audited as `tags` (sorted slugs).
- Public: see [data-flow.md](./data-flow.md#tags-to-visitors). Retired tags are not shown.
- Backup: `npm run db:places:save` writes `tags` (group order) and `verifiedAt` / `verifiedByEmail`; `load` adds tags that exist and apply to the category (old slugs mapped as in the seed), lists the rest, and sets `verified_by` only when a staff member with that email exists.

### Settings → Tags (`/admin/settings/tags`, `category.manage`)

One card per group: name, "Pick one" pill, the categories it shows for, tag count, Edit (name, pick-one switch, category chips: none = every category). Each tag row: label (tap to rename; the slug is shown and never changes), slug · number of places, up/down, and a switch to hide/show. Shared tags (Chain under Kitchen) show "Also in Coffee & craft · edit it there". "Add a tag…" at the bottom of each card; "New group" at the end. No delete (hide instead); no group reordering.

## Tests

- `places.test.ts` "tags": groups listing (shared tags, active only), create + audit, unknown/inactive/out-of-category/pick-one refused, inactive kept, category change drops + audit, merge scope; "author verified": stamp, keep first date, clear, audit, revalidation, scope, guests refused.
- `settings/tags/actions.test.ts`: admin-only, create/edit group (scope, pick-one refused when crowded), add/rename/reorder/hide tags, audit + revalidation, `slugFromLabel`.
- Playwright screenshots at 390 px (editor tags for Café and Food, category warning, Highlights, Settings → Tags, place page, city page) were checked by hand; no e2e spec was added for these screens.

- `web/src/lib/places/places.test.ts` → "tags": list order, create + audit, unknown/malformed, replace + audit before/after + no-op, revalidation, scope, merge.
- `web/src/app/admin/(console)/places/actions.test.ts`: tags through the form actions, unknown tag under Tags, bad Facebook link, `checkFacebookPage`, `readMapsLink` (short link mocked), Facebook flag on/off for `startAddPlace` and `refetchFromFacebook`.
- `places-form.test.ts`: the `tags` field (parse, limits, edit absent vs empty), category required, `nameFromMapsUrl`, `looksLikeLink`, `googleMapsPinUrl`.
- Not covered: browser behaviour of the editor (sticky bar, Enter, unsaved-changes prompts); no component test runner or e2e run for this change.
