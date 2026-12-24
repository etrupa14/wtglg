# Source ingestion — data flow

**Planned (M7).** Done when: "A pasted IG/FB/Threads post becomes a submission with duplicate suggestions" (`docs/plans/mvp-build-plan.md` §6).

## 1. Paste-a-link import

```mermaid
sequenceDiagram
  actor S as Staff
  participant UI as /admin/imports (planned)
  participant SVC as Import service (planned)
  participant EX as extractIdentifiers (existing)
  participant FM as findMatches (existing)
  participant DB as Postgres

  S->>UI: post URL + caption text (+ photo URLs)
  UI->>SVC: requireCan(...) then import
  SVC->>SVC: platform from URL host (facebook / instagram / threads / other)
  SVC->>DB: insert source_imports(platform, url, raw_text, raw_media, created_by_id)
  SVC->>EX: url + caption
  EX-->>SVC: identifiers (facebook_url, instagram_handle, threads_handle, website_domain, phone)
  S->>UI: confirm/complete name, destination, category, pin
  SVC->>FM: name, lat/lng, identifiers, destinationId
  FM-->>SVC: candidates with reasons
  SVC->>DB: insert submissions(kind new_place, origin import, payload, staff_id, source_import_id, match_candidates)
  SVC-->>UI: submission in queue
```

Notes:
- Nothing is fetched from the platform. All content comes from what the staff member pastes (or a bookmarklet copies from the page they already have open).
- A post URL often identifies the **author**, not the place: a Threads post URL yields the author's handle, an Instagram post URL yields nothing, a Facebook group post yields nothing. The caption's `@handles` and links are usually the better signals.
- The raw source stays in `source_imports` for later review and attribution.

## 2. Review

The submission is reviewed in the moderation queue like any other (approve as new place / merge into existing / reject). See [moderation data flow](../moderation/data-flow.md).

## 3. Imported photos

Photos referenced in `raw_media` are **not** published automatically. A photo from a social post may be added through the normal photo pipeline only once the owner's permission is noted; it records `credit` and `source_url` and stays `pending` until approved.

## 4. Later: automated fetchers

Fetchers would write `source_imports` rows the same way and reuse the rest of the flow unchanged — only for sources whose terms allow it.
