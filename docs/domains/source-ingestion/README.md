# Source ingestion

> Many good Philippine places are first shared in Facebook groups, on Instagram and on Threads. Source ingestion turns such a post into a candidate place for the moderation queue. Because Meta and Threads terms forbid automated scraping (and their APIs don't expose group posts), the MVP is **paste-a-link**: staff paste the post URL and its caption; the app extracts what it can, keeps the raw source, and creates a submission with duplicate suggestions. Automated fetchers may plug in later behind the same interface.

**State: planned (M7).** The data model (`source_imports`, `import_platform` enum, `submissions.source_import_id`) and the identifier extraction helpers exist; there is no import screen, service or fetcher.

## Status

| Ticket | Description | Status |
|---|---|---|
| M0/M2 | `source_imports` table, `import_platform` enum, `submissions.source_import_id` | ✅ Live (schema only, unused) |
| M2 | Identifier normalisation and `extractIdentifiers(text)` for FB / IG / Threads / website / phone | ✅ Live (`web/src/lib/identity/identifiers.ts`) |
| M7 | Paste-a-link import screen (`/admin/imports`) creating a submission with duplicate suggestions | 📋 Planned |
| _(no ticket)_ | Bookmarklet capturing URL + caption from the open page | 📋 Planned (optional) |
| Later | Automated fetchers behind `source_imports` | 📋 Planned — only where platform terms allow |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | _Planned_: `app/admin/imports/`; existing `lib/identity/*`, `lib/places/matches.ts` |
| Postgres | `source_imports`, `submissions`, `place_identifiers` |

## Docs

- [Architecture](./architecture.md) — data model, helpers, planned components
- [Data flow](./data-flow.md) — planned paste-a-link flow
- [Roles](./roles.md) — staff-only
- [Business rules](./business-rules.md) — platform terms, photo permission, open questions

## Related domains

- [moderation](../moderation/README.md) — imported candidates are reviewed in the same queue
- [place-identity](../place-identity/README.md) — FB/IG/Threads identifiers are the strongest duplicate signal
- [photos](../photos/README.md) — imported photos need the owner's permission before publishing
- [community-submissions](../community-submissions/README.md) — the other non-staff-entered route into the queue
- [staff-access](../staff-access/README.md) — imports are staff-only
