# Places — the staff place editor and tags

Owner decisions (2026-12-26): places are added **by hand** for now (no screenshot/AI reading, no auto-fetch); the old form "felt bad", so it was rebuilt to feel like the best listing editors (Airbnb host listing, Google Business Profile, Booking.com extranet): calm, fast, mobile-first, easy to work through many places. Tags were added for filtering and, later, search/RAG.

Code: `web/src/app/admin/(console)/places/PlaceEditor.tsx` (the form), `PlaceFields.tsx` (inputs, chips, switches), `web/src/styles/place-form.css` (`pf-*`). Used by `/admin/places/new` (mode `add`) and `/admin/places/<id>` (mode `edit`).

## Layout

One column of cards (max 720 px), labels above inputs, 52 px inputs, 44 px chips:

| Card | Fields | Notes |
|---|---|---|
| Facebook page (add only) | Facebook page link (optional) | Checked when the box loses focus (`checkFacebookPage`): "Checking…", "Not added yet.", the Page-link message as a field error, or **"Already added: <name>"** (linked when the staff member can open it). "Already added" disables both save buttons. "Fill from Facebook" only when `FACEBOOK_FETCH_ENABLED=true`. |
| Basics | Name, City (add only), Category (chips, pick one; changing it with tags that won't apply shows "Changing category removes: X, Y"), Location, Area, Street address | Name, city, category and location are required; the rest say "Optional". Location reads the place's own pin (`!3d…!4d…`) before the map centre (`@…`), with the same reader as the visitor form (`parseLocation`). It shows a pin preview ("9.78690, 126.15630 · Open in Google Maps") as soon as a pin can be read; a short link (maps.app.goo.gl) is read on the server ("Reading the link…"). A `/maps/place/<Name>/` link offers **"Use name from Google Maps: <Name>"** while Name is empty. Add mode shows "Possible duplicate" / "Already added" here (live, debounced). |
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

### Taxonomy (slugs are stable; labels and icons can be changed in Settings → Tags)

Owner decision (2026-12-26, later the same day): four categories only (Food, Sports "Courts & gyms", Clothing "Clothing shops", Gigs & events "Gig spots"), so the outdoor and stay groups went and courts, shops and gig spots got their own. Each tag has a default icon (key of `web/src/lib/tag-icons.ts`), shown at 16 px before the label.

| Group (slug) | Applies to | Tags: label `slug` icon |
|---|---|---|
| Good for (`good-for`) | every category | Date night `date-night` heart · Solo `solo` user · Barkada `barkada` users · Family with kids `family-with-kids` baby · Work / study `work-study` laptop · Pets welcome `pet-friendly` paw-print |
| Vibe (`vibe`) | every category | Intimate `intimate` lamp · Cozy `cozy` armchair · Quiet `quiet` volume-x · Lively `lively` party-popper · Playful `playful` dices · Aesthetic / photo spot `aesthetic` camera · Hole-in-the-wall `hole-in-the-wall` door-open · Local favourite `local-favourite` heart-handshake |
| Practical (`practical`) | every category | Parking `parking` square-parking · Aircon `aircon` snowflake · Wi-Fi `wifi` wifi · Power outlets `power-outlets` plug-zap · Open late `open-late` moon · Cash only `cash-only` banknote · Reservations `reservations` calendar-check · Wheelchair access `wheelchair-access` accessibility |
| Price (`price`), **pick one** | every category | ₱ · Budget `price-budget` · ₱₱ · Mid-range `price-mid` · ₱₱₱ · Splurge `price-splurge` (no icons: the ₱ marks are the icon) |
| Coffee & craft (`coffee-craft`) | Food | Specialty coffee `specialty-coffee` coffee · Roasts in-house `roasts-in-house` flame · Single origin `single-origin` map-pin · Pour-over / filter `pour-over` droplet · Espresso bar `espresso-bar` gauge · Local beans `local-beans` sprout · Matcha & tea `matcha-tea` leaf · Baked in-house `baked-in-house` croissant · Chain `chain` link |
| Kitchen (`kitchen`) | Food | Homegrown / family-run `homegrown` house · Chef-driven `chef-driven` chef-hat · Filipino heritage `filipino-heritage` soup · Regional specialty `regional-specialty` map · Street food `street-food` drumstick · Farm-to-table `farm-to-table` wheat · Vegetarian-friendly `vegetarian-friendly` salad · Halal `halal` moon-star · Eat-all-you-can `eat-all-you-can` utensils-crossed |
| Drinks (`drinks`) | Food, Gigs & events | Craft cocktails `craft-cocktails` martini · Craft beer `craft-beer` beer · Natural wine `natural-wine` grape · Speakeasy `speakeasy` key-round · Live music `live-music` music · Rooftop `rooftop` building-2 · Videoke `videoke` mic-vocal |
| Sport (`sport`) | Sports | Basketball `basketball` basketball · Badminton `badminton` shuttlecock · Volleyball `volleyball` volleyball · Tennis `tennis` tennis-ball · Futsal / football `futsal-football` football · Boxing / Muay Thai `boxing-muay-thai` boxing-glove · Climbing `climbing` mountain · Weights / gym floor `weights-gym-floor` dumbbell · Functional / CrossFit-style `functional-training` biceps-flexed · Swimming `swimming` person-swimming · Running track `running-track` person-running |
| Court & gym (`court-gym`) | Sports | Indoor `indoor` warehouse · Covered outdoor `covered-outdoor` umbrella · Lights at night `lights-at-night` lightbulb · Hourly court rental `hourly-court-rental` hourglass · Walk-ins welcome `walk-ins-welcome` footprints · Day pass `day-pass` calendar-clock · Members only `members-only` user-check · Coaches / trainers `coaches-trainers` whistle · Showers `showers` shower-head · Lockers `lockers` lock · Equipment rental `equipment-rental` package |
| Style (`style`) | Clothing | Streetwear `streetwear` shirt · Thrift / ukay-ukay `thrift-ukay-ukay` recycle · Vintage `vintage` clock · Local brand `local-brand` tag · Sneakers `sneakers` sport-shoe · Limited drops `limited-drops` sparkles · Tailor-made `tailor-made` scissors · Workwear `workwear` hard-hat |
| Shop (`shop`) | Clothing | Fitting room `fitting-room` door-closed · Alterations `alterations` ruler · Plus sizes `plus-sizes` circle-plus · Sells online too `sells-online` globe |
| Sound (`sound`) | Gigs & events | Indie / alternative `indie-alternative` guitar · Rock / punk `rock-punk` zap · Hip-hop / rap `hip-hop-rap` mic · Jazz `jazz` piano · Electronic `electronic` disc-3 · Acoustic / OPM `acoustic-opm` radio · Open mic `open-mic` mic-vocal |
| Venue (`venue`) | Gigs & events | Small & sweaty (intimate room) `intimate-room` flame · Standing room `standing-room` person-standing · Seated `seated` sofa · Cover charge `cover-charge` ticket · Free entry `free-entry` ticket-check · All ages `all-ages` users-round · 18+ `eighteen-plus` id-card · Full bar `full-bar` wine · Gig calendar online `gig-calendar-online` calendar-days |

Pickleball is left out on purpose (owner's taste); admins can add it in Settings → Tags. **Chain** lives in Coffee & craft only now: with Coffee & craft and Kitchen both on Food, its old "also in Kitchen" link would show it twice, so migration 0010 removed it. Retired with their tags and the places' picks: Outdoors (`outdoors`) and Stay type (`stay-type`).

### Data and rules

- Tables: `tag_groups` (slug, label, sort order, `single`, `category_ids`) and `tags` (`group_id`, `also_in_group_ids`, `sort_order` within the group, `active`, `icon`), migrations `0005_tag_groups`, `0010_four_categories` (retargeting and retiring groups) and `0011_tag_icons_owner_verified` (`tags.icon`).
- Icons: `tags.icon` holds a key of the registry `web/src/lib/tag-icons.ts` (a curated allowlist of ~130 lucide icons, each imported by name so tree-shaking works). `null` = never set; `""` = an admin chose "No icon". `TagIcon` renders it at 16 px, `aria-hidden`, before the label on every chip (editor, place page, city filters, the business preview); it takes the chip's text colour, so selected/unselected and light/dark follow the chip. In the editor a chip with an icon leads with it and ends in a ✓ when picked; a chip without one keeps the +/✓. Rules BR-20..20d in [business-rules.md](./business-rules.md).
- Seed (`npm run db:seed`, idempotent): inserts missing groups and tags by slug and leaves existing rows alone (admin edits win). Default icons are filled only where `icon` is null, so an admin's icon (or "No icon") is never overwritten. Once, while the old `amenities`/`size` groups exist, it converts the first list: parking → Practical, pet-friendly → Good for as "Pets welcome", intimate → the new Vibe order; places' `community` → `local-favourite`, `commercial` → `chain` (Café/Food places only), `small` dropped; then the old tags and groups are deleted.
- Service: `createPlace` / `updatePlace` take `tagSlugs` (+ `authorVerified`); validation errors are `TagValidationError`, shown under Tags ("Check the tags."). Audited as `tags` (sorted slugs).
- Public: see [data-flow.md](./data-flow.md#tags-to-visitors). Retired tags are not shown.
- Backup: `npm run db:places:save` writes `tags` (group order) and `verifiedAt` / `verifiedByEmail`; `load` adds tags that exist and apply to the category (old slugs mapped as in the seed), lists the rest, and sets `verified_by` only when a staff member with that email exists.

### Settings → Tags (`/admin/settings/tags`, `category.manage`)

One card per group: name, "Pick one" pill, the categories it shows for, tag count, Edit (name, pick-one switch, category chips: none = every category). Each tag row: icon + label (tap to edit the label and the icon; the slug is shown and never changes; the icon picker is a search box over the registry, a grid of icons and "No icon", posted as one hidden `icon` field and checked server-side by `renameTag` against the registry, audited as `tag.icon`), slug · number of places, up/down, and a switch to hide/show. Shared tags (Chain under Kitchen) show "Also in Coffee & craft · edit it there". "Add a tag…" at the bottom of each card; "New group" at the end. No delete (hide instead); no group reordering.

## Tests

- `places.test.ts` "tags": groups listing (shared tags, active only), create + audit, unknown/inactive/out-of-category/pick-one refused, inactive kept, category change drops + audit, merge scope; "author verified": stamp, keep first date, clear, audit, revalidation, scope, guests refused.
- `settings/tags/actions.test.ts`: admin-only, create/edit group (scope, pick-one refused when crowded), add/rename/reorder/hide tags, icons (registry only, `""` = No icon, absent = unchanged, `tag.icon` audit), audit + revalidation, `slugFromLabel`.
- `web/src/lib/tag-icons.test.ts`: registry keys and allowlist validation, no `import *`, every reference tag (but Price) has a registry icon, slugs unique and hyphenated, group scopes, no pickleball.
- `web/src/db/four-categories-migration.test.ts`: migration 0010 on a database that still has a café, Outdoors and Chain-in-Kitchen (in a rolled-back transaction, run twice).
- Playwright screenshots at 390 px (editor tags card, Highlights with Owner verified, Settings → Tags icon picker, place page, city page rail; light and dark) were checked by hand; no e2e spec was added for these screens.

- `web/src/lib/places/places.test.ts` → "tags": list order, create + audit, unknown/malformed, replace + audit before/after + no-op, revalidation, scope, merge.
- `web/src/app/admin/(console)/places/actions.test.ts`: tags through the form actions, unknown tag under Tags, bad Facebook link, `checkFacebookPage`, `readMapsLink` (short link mocked), Facebook flag on/off for `startAddPlace` and `refetchFromFacebook`.
- `places-form.test.ts`: the `tags` field (parse, limits, edit absent vs empty), category required, `nameFromMapsUrl`, `looksLikeLink`, `googleMapsPinUrl`.
- Not covered: browser behaviour of the editor (sticky bar, Enter, unsaved-changes prompts); no component test runner or e2e run for this change.
