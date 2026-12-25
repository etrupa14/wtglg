# Source ingestion — architecture

```mermaid
flowchart LR
  S[Staff]
  UI[/admin/imports/new<br/>ImportForm/]
  ACT[actions.ts<br/>server actions]
  FB[lib/imports/facebook.ts]
  G[(graph.facebook.com<br/>fixed host)]
  SVC[createImport<br/>lib/imports/service.ts]
  FM[findMatches<br/>lib/places/matches.ts]
  SI[(source_imports<br/>platform + cleaned URL)]
  SUB[(submissions<br/>origin import, pending)]
  Q[/admin/queue<br/>badge + origin filter/]

  S --> UI --> ACT
  ACT -->|Page link, optional| FB -.-> G
  ACT --> SVC
  ACT -->|live duplicate check| FM
  SVC --> FM
  SVC --> SI
  SVC --> SUB --> Q
```

Post links are never fetched. The only outbound call is the optional Graph request for a Facebook **Page**, to a fixed host.

## Components

| Component | Path | Responsibility |
|---|---|---|
| `source_imports` | `web/src/db/schema.ts` | `platform`, `url` (normalised), `created_by_id`. `raw_text` and `raw_media` are deliberately always empty: posts carry other people's words, faces and photos (privacy law, copyright). The columns stay (dropping them is a separate, optional migration) |
| URL helpers | `web/src/lib/imports/url.ts` | Pure. `detectPlatform` (facebook.com / fb.com, instagram.com, threads.net / threads.com, else `other`), `normalizePostUrl` (https, no www/m, no fragment, tracking params and trailing slash removed; on Facebook only the post-identifying params are kept) |
| Import service | `web/src/lib/imports/service.ts` | `createImport(staff, input)`: validates everything first, `can(staff, "import.create", {destinationId})` per place, `findMatches` per place, then one transaction (advisory lock on the URL, find or create the `source_imports` row, one submission per place, audit) |
| Schemas | `web/src/lib/imports/schemas.ts` | Per-place fields (name, destination, category, pin via the submissions location parser, area, address, description <= 500, hours, business links, phone). Each business link must parse as that kind of identifier (a post, group or Threads post link is refused). `linksFor` stores canonical links that `extractIdentifiers` reads back |
| Queries | `web/src/lib/imports/queries.ts` | `listImports`, `findImportByUrl` (scoped moderators only see imports they made or with a place in their destinations) |
| Facebook Page prefill | `web/src/lib/imports/facebook.ts` | `parsePageLink`, `fetchPage`, `mapPage`; see data flow |
| Submissions internals | `web/src/lib/submissions/service.ts` | `insertImportSubmission(tx, ...)`; `NewPlacePayload` gained optional `phone`, `website`, `hours` (imports only) |
| Queue | `web/src/lib/submissions/review.ts` | `QueueItem.source {platform, url}` (left join on `source_imports`), `listQueue({ origin })` |
| Screens | `web/src/app/admin/(console)/imports/**`, `queue/**` | Form with repeatable place blocks, per-block debounced duplicate check, imports list; queue badge "Imported from Facebook post", origin filter, staff-only source link (`rel="noopener noreferrer nofollow"`, new tab) on the item page |
| Tests | `web/src/lib/imports/*.test.ts` | URL cleaning, service against the local DB, Facebook link parsing / mapping / degraded paths with `fetch` mocked |

## Data stored per import

`source_imports`: platform, cleaned post URL, staff id. Per place, `submissions.payload`: name, destination, category, lat/lng, area, address, description (staff's own words), hours, links (the business's own Facebook page, Instagram, Threads, website, phone), phone, website. Nothing else; the post URL is not in the payload and is never rendered outside `/admin`.

## External dependencies

Meta Graph API (`graph.facebook.com`), optional, Pages only. No other platform is called.
