# Source ingestion

> Many good Philippine places are first shared in Facebook groups, on Instagram and on Threads, and many have a public Facebook Page. Staff turn them into candidate places for the review queue. **Post links are paste-a-link only**: a staff member reads the public post as a person, pastes the link and types the place facts. **Facebook Pages** can additionally prefill the form through Meta's official Graph API. Nothing from a post is fetched or scraped, no personal data about posters or commenters is kept, and the source link is visible to staff only.

**State: built (M7).** `/admin/imports` (list), `/admin/imports/new` (form), origin badge and filter in `/admin/queue`, `import.create` permission, the Facebook Page prefill (needs Meta setup, off until configured).

## Why paste-a-link for posts

| Constraint | Consequence |
|---|---|
| Meta (Facebook, Instagram) and Threads terms forbid automated collection | No scrapers, crawlers, bookmarklets that read the page, or headless browsers. Post links are never fetched |
| No Groups API for this use | Group posts can't be read through an API either; staff paste the link of a post they can see publicly |
| Philippine Data Privacy Act (RA 10173) | Posts carry personal data (names, faces, profiles, comments). Keep **place facts only**; never store the poster's or commenters' names, handles, photos or text. Personal profiles are never fetched |
| Copyright | Captions and photos belong to their authors: don't copy them. Write the description in your own words; photos only with the owner's permission through the normal photo flow |

## Status

| Ticket | Description | Status |
|---|---|---|
| M0/M2 | `source_imports` table, `import_platform` enum, `submissions.source_import_id`, `submission_origin = import` | ✅ Live |
| M2 | Identifier normalisation and `extractIdentifiers(text)` | ✅ Live (`web/src/lib/identity/identifiers.ts`) |
| M6 | Review queue that imports land in | ✅ Live |
| M7 | Paste-a-link import (`/admin/imports`): platform detection, URL cleaning, repeatable place blocks, live duplicate check, duplicate-link guard, queue badge + origin filter | ✅ Built |
| M7 | Facebook Page prefill through the Graph API (`lib/imports/facebook.ts`) | ✅ Built; hidden unless `FACEBOOK_FETCH_ENABLED=true` (off by default, 2026-12-26), and inactive until `FACEBOOK_APP_ID` / `FACEBOOK_APP_SECRET` are set and Meta approves the app (see [Meta setup](./business-rules.md#meta-setup-facebook-page-prefill)) |
| — | Scrapers, automated fetchers of posts, bookmarklets | ❌ Not planned (platform terms, privacy) |
| — | Photos from Facebook Pages | ❌ Not fetched (see business rules BR-9) |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | `app/admin/(console)/imports/**`, `lib/imports/**`, `lib/submissions/**`, `lib/identity/*`, `lib/places/matches.ts` |
| Postgres | `source_imports`, `submissions`, `place_identifiers` |
| Meta Graph API | Page public details only, server-side, optional |

## Docs

- [Architecture](./architecture.md) — components, data model
- [Data flow](./data-flow.md) — import, Facebook prefill, review
- [Roles](./roles.md) — `import.create`
- [Business rules](./business-rules.md) — terms, privacy, copyright, Meta setup

## Related domains

- [moderation](../moderation/README.md) — imported candidates are reviewed in the same queue
- [place-identity](../place-identity/README.md) — FB/IG/Threads identifiers are the strongest duplicate signal
- [photos](../photos/README.md) — imported photos need the owner's permission before publishing
- [community-submissions](../community-submissions/README.md) — the live non-staff route into the queue
- [staff-access](../staff-access/README.md) — imports are staff-only
