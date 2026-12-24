# Source ingestion — business rules

Rules marked **(planned)** come from `docs/plans/mvp-build-plan.md` §2 "Imports from social platforms" and are not enforced in code yet.

**BR-1 No scraping of Meta or Threads.**
Meta (Facebook, Instagram) and Threads terms forbid automated scraping, and their APIs don't expose group posts. The MVP never fetches from these platforms; staff paste the link and text themselves. Why: platform terms; decided in the build plan. Any future fetcher must be checked against the source's terms first.

**BR-2 Paste-a-link first.** (planned)
Input is a post URL plus the caption/text (optionally via a bookmarklet on the page the staff member already has open). The system extracts candidate fields and creates a submission.

**BR-3 Keep the raw source.** (planned; table exists)
Every import stores `platform`, `url`, `raw_text`, `raw_media` and `created_by_id` in `source_imports`; the submission links back via `source_import_id`. Enforced (schema): `web/src/db/schema.ts`.

**BR-4 Imports go through the same queue.** (planned)
`submissions.origin = import`; nothing imported is public until approved. See [moderation BR-1](../moderation/business-rules.md).

**BR-5 Duplicate detection uses platform identifiers.**
Facebook page URLs, Instagram and Threads handles, website domains and phone numbers are normalised canonically; an exact `(kind, value)` hit means "same place". Post, reel, story and share URLs don't count as a page identity (Instagram/Facebook return null; Threads post URLs identify the author). Bare `@handle` in text is read as Instagram. Social hosts never count as a website. Enforced: `web/src/lib/identity/identifiers.ts` (tests: `identifiers.test.ts`).

**BR-6 Imported photos need the owner's permission.** (planned)
Photos copied from social posts stay pending until permission is noted; the photo stores `credit` and `source_url`, and the uploader must still tick the rights confirmation. Enforced today only by the generic rights tick in `requestPhotoUpload`.

**BR-7 Fetchers plug in behind `source_imports`.** (planned, Later)
Automated sources write the same rows so the rest of the pipeline doesn't change.

## Edge cases

- A Facebook group post URL (`facebook.com/groups/...`) yields no identifier; the place's own page link in the caption does.
- The same post imported twice: no unique constraint on `source_imports.url` today, so two submissions could be created; the identifier/duplicate check on the second would point at the first only once it is a place.
- `source_imports.created_by_id` is set null if the staff member is deleted (disable is the normal path, which keeps it).
- The poster's handle may be a person (a reviewer), not the business; moderators should not attach it as the place's identifier.

## Open questions

- Which permission gates imports (`place.edit` or a new `import.create`)? Should moderators import, or admins only?
- Should `source_imports.url` be unique (or normalised) to stop double imports?
- How is "owner's permission" for imported photos recorded — a field, a note, or the existing `credit` + rights tick?
- Does the bookmarklet ship in M7 or later?
