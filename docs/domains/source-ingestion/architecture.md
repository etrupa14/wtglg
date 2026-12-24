# Source ingestion — architecture

**Planned (M7).** Solid edges exist today; dashed edges are planned.

```mermaid
flowchart LR
  S[Staff]
  BM[Bookmarklet<br/>planned, optional]
  UI[/admin/imports<br/>planned/]
  SVC[Import service<br/>planned]
  EX[extractIdentifiers<br/>lib/identity/identifiers.ts]
  FM[findMatches<br/>lib/places/matches.ts]
  SI[(source_imports)]
  SUB[(submissions<br/>origin import)]
  Q[/admin/queue/]
  F[Automated fetchers<br/>Later, only where terms allow]

  S -.-> UI
  BM -.-> UI
  UI -.-> SVC
  SVC -.-> SI
  SVC --> EX
  SVC -.-> FM
  SVC -.-> SUB
  SUB -.-> Q
  F -.-> SI
```

## Existing building blocks

| Component | Path | Responsibility |
|---|---|---|
| `source_imports` table | `web/src/db/schema.ts` | `platform` (`import_platform`: facebook \| instagram \| threads \| other), `url`, `raw_text`, `raw_media` (jsonb string[]), `created_by_id` (staff, set null), `created_at` |
| `submissions.source_import_id` | `web/src/db/schema.ts` | Links a submission to its raw source (set null if the import is deleted); `origin = import` |
| Identifier extraction | `web/src/lib/identity/identifiers.ts` | `extractIdentifiers(text)` pulls FB page URLs, Instagram handles (bare `@handle` read as Instagram), Threads handles (URL only), website domains and PH phone numbers from free text |
| Normalisers | `web/src/lib/identity/identifiers.ts` | `normalizeFacebookUrl` (post/share/photo URLs resolve to the page or yield null; tracking params dropped), `normalizeInstagramHandle` (post/reel/story URLs yield null), `normalizeThreadsHandle` (post URLs still identify the author), `normalizeWebsiteDomain` (social hosts never count as a website), `normalizePhone` (E.164, PH default) |
| Duplicate search | `web/src/lib/places/matches.ts` | `findMatches` with `identifiers` → identifier hit ranks first |
| Tests | `web/src/lib/identity/identifiers.test.ts` | Normalisation and extraction cases |

## Planned components

| Component | Planned path (plan §5) | Responsibility |
|---|---|---|
| Import screen | `app/admin/imports/` | Paste URL + caption (+ optional photo URLs), pick destination/category, review extracted fields |
| Import service | `lib/moderation/` or `lib/imports/` (TBD) | Detect platform from URL, store `source_imports`, extract identifiers, run `findMatches`, create `submissions` (`origin = import`) |
| Permission | `lib/permissions.ts` | No `import.*` action exists yet; see open questions |

## External dependencies

None today. Meta (Facebook, Instagram) and Threads are **not** called: no scraping and no API use in the MVP.
