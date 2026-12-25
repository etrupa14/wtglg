# Source ingestion — architecture

**Planned (M7), not built.** Solid edges exist today; dashed edges are planned.

```mermaid
flowchart LR
  S[Staff]
  UI[/admin/imports<br/>planned/]
  SVC[Import service<br/>planned]
  EX[extractIdentifiers<br/>lib/identity/identifiers.ts]
  FM[findMatches<br/>lib/places/matches.ts]
  SI[(source_imports<br/>link, staff-only)]
  SUB[(submissions<br/>origin import, pending)]
  Q[/admin/queue<br/>live/]

  S -.-> UI
  UI -.-> SVC
  SVC -.-> SI
  SVC -.-> EX
  SVC -.-> FM
  SVC -.-> SUB
  SUB -.-> Q
```

There is deliberately no fetcher, scraper or bookmarklet: everything comes from what the staff member pastes or types.

## Existing building blocks

| Component | Path | Responsibility |
|---|---|---|
| `source_imports` table | `web/src/db/schema.ts` | `platform` (`import_platform`: facebook \| instagram \| threads \| other), `url`, `raw_text`, `raw_media` (jsonb string[]), `created_by_id` (staff, set null), `created_at`. Under the privacy rules `raw_text` / `raw_media` should stay empty (see business rules) |
| `submissions.source_import_id` | `web/src/db/schema.ts` | Links a submission to its source (set null if the import is deleted); `origin = import` |
| Identifier extraction | `web/src/lib/identity/identifiers.ts` | `extractIdentifiers(text)` pulls FB page URLs, Instagram handles (bare `@handle` read as Instagram), Threads handles (URL only), website domains and PH phone numbers from free text |
| Normalisers | `web/src/lib/identity/identifiers.ts` | `normalizeFacebookUrl` (post/share/photo/group URLs resolve to the page or yield null; tracking params dropped), `normalizeInstagramHandle` (post/reel/story URLs yield null), `normalizeThreadsHandle` (post URLs identify the author), `normalizeWebsiteDomain` (social hosts never count as a website), `normalizePhone` (E.164, PH default) |
| Duplicate search | `web/src/lib/places/matches.ts` | `findMatches` with `identifiers` → identifier hit ranks first |
| Review queue | `web/src/lib/submissions/review.ts`, `web/src/app/admin/(console)/queue/**` | Live for `origin = community`; lists filter by kind, not origin, so `new_place` imports would appear under New places |
| Tests | `web/src/lib/identity/identifiers.test.ts` | Normalisation and extraction cases |

## Planned components

| Component | Planned path | Responsibility |
|---|---|---|
| Import screen | `app/admin/imports/` | Paste the post link; type name, destination, category, pin (same parsing as `/suggest`), the place's own page/website/phone; review duplicate suggestions |
| Import service | `lib/imports/` (TBD) | Detect platform from the URL host, store the link in `source_imports`, extract identifiers from the place facts only, run `findMatches`, create a pending `submissions` row (`origin = import`, `staff_id`, `source_import_id`) |
| Permission | `lib/permissions.ts` | No `import.*` action exists yet; see open questions |

## External dependencies

None. Meta (Facebook, Instagram) and Threads are **not** called — no scraping and no API use.
