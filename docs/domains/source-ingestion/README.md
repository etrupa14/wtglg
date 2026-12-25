# Source ingestion

> Many good Philippine places are first shared in Facebook groups, on Instagram and on Threads. Source ingestion will let staff turn such a post into a candidate place for the review queue. It is planned as **paste-a-link only**: a staff member pastes the link to a public post and types in the place facts (name, pin, category, the place's own page or website). Nothing is fetched or scraped, no personal data about the poster or commenters is kept, and the source link is visible to staff only.

**State: planned (M7), not built.** The data model (`source_imports`, `import_platform` enum, `submissions.source_import_id`, `origin = import`) and the identifier helpers exist; there is no import screen, service or permission yet. The community queue it will feed is live.

## Why paste-a-link only

| Constraint | Consequence |
|---|---|
| Meta (Facebook, Instagram) and Threads terms forbid automated collection | No scrapers, crawlers, bookmarklets that read the page, or headless browsers |
| No Groups API for this use | Group posts can't be read through an API either; staff paste the link of a post they can see publicly |
| Philippine Data Privacy Act (RA 10173) | Posts carry personal data (names, faces, profiles, comments). Keep **place facts only**; never store the poster's or commenters' names, handles, photos or text |
| Copyright | Captions and photos belong to their authors: don't copy them. Write the description in our own words; photos only with the owner's permission through the normal photo flow |

## Status

| Ticket | Description | Status |
|---|---|---|
| M0/M2 | `source_imports` table, `import_platform` enum, `submissions.source_import_id`, `submission_origin = import` | ✅ Live (schema only, unused) |
| M2 | Identifier normalisation and `extractIdentifiers(text)` for FB / IG / Threads / website / phone | ✅ Live (`web/src/lib/identity/identifiers.ts`) |
| M6 | Review queue (`/admin/queue`) that imports will land in | ✅ Live (community submissions only today) |
| M7 | Paste-a-link import screen (`/admin/imports`) creating a pending submission with duplicate suggestions | 📋 Planned, not built |
| — | Scrapers, automated fetchers, bookmarklets | ❌ Not planned (platform terms, privacy) |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | _Planned_: `app/admin/imports/`; existing `lib/identity/*`, `lib/places/matches.ts`, `lib/submissions/review.ts` |
| Postgres | `source_imports`, `submissions`, `place_identifiers` |

## Docs

- [Architecture](./architecture.md) — data model, helpers, planned components
- [Data flow](./data-flow.md) — planned paste-a-link flow
- [Roles](./roles.md) — staff-only
- [Business rules](./business-rules.md) — terms, privacy, copyright, open questions

## Related domains

- [moderation](../moderation/README.md) — imported candidates will be reviewed in the same queue
- [place-identity](../place-identity/README.md) — FB/IG/Threads identifiers are the strongest duplicate signal
- [photos](../photos/README.md) — imported photos need the owner's permission before publishing
- [community-submissions](../community-submissions/README.md) — the live non-staff route into the queue
- [staff-access](../staff-access/README.md) — imports are staff-only
