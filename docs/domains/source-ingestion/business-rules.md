# Source ingestion — business rules

Imports are **planned (M7), not built**. Rules marked **(planned)** are design decisions, not enforced in code yet.

**BR-1 No scraping or automated collection.**
Meta (Facebook, Instagram) and Threads terms forbid automated collection, and there is no Groups API for this use. The app never fetches from these platforms — no scrapers, crawlers, headless browsers or bookmarklets that read the page. Staff paste a link and type the facts. The same applies everywhere: `/suggest` rejects short Google Maps links rather than fetching them.

**BR-2 Paste-a-link only, public posts only.** (planned)
Input is the link to a post the staff member can see publicly, plus the place facts they type: name, destination, category, pin, and the place's own Facebook page / Instagram / website / phone. Content from private or closed groups is not imported.

**BR-3 Keep place facts only — no personal data.** (planned)
Under the Philippine Data Privacy Act (RA 10173) the poster's and commenters' names, handles, profile links, faces and text are personal data and are **not** stored. `source_imports.raw_text` and `raw_media` stay empty; descriptions are written in staff's own words. A post URL that identifies a person (e.g. a Threads post URL → author handle) is never attached as the place's identifier.

**BR-4 The source link is staff-only.** (planned)
`source_imports.url` is kept for review and attribution and shown only in the admin; it is never rendered on public pages.

**BR-5 Respect copyright.** (planned)
Captions and photos belong to their authors and are not copied. A photo from a post can be added only with the owner's permission, through the normal photo flow (rights tick, `credit`, `source_url`), and stays `pending` until approved.

**BR-6 Imports go through the review queue.** (planned)
An import creates a `pending` submission (`origin = import`, `source_import_id`, `staff_id`, `match_candidates` from `findMatches`); nothing imported is public until a moderator approves or merges it. See [moderation](../moderation/business-rules.md).

**BR-7 Duplicate detection uses platform identifiers.**
Facebook page URLs, Instagram and Threads handles, website domains and phone numbers are normalised canonically; an exact `(kind, value)` hit means "same place". Post, reel, story, share and group URLs don't count as a page identity. Bare `@handle` in text is read as Instagram. Social hosts never count as a website. Enforced: `web/src/lib/identity/identifiers.ts` (tests: `identifiers.test.ts`).

## Edge cases

- A Facebook group post URL (`facebook.com/groups/...`) yields no identifier; the place's own page link typed by staff does.
- The same post imported twice: no unique constraint on `source_imports.url`; the second submission's duplicate check finds the first only once it is a place.
- `source_imports.created_by_id` is set null if the staff member is deleted (disable is the normal path, which keeps it).

## Open questions

- Which permission gates imports (`place.edit` or a new `import.create`)? Moderators or admins only?
- Should `raw_text` / `raw_media` be dropped from the schema, given BR-3?
- Should `source_imports.url` be unique (or normalised) to stop double imports?
- Separate queue tab for imports, or under New places with an origin badge?
