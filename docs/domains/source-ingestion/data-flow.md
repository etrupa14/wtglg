# Source ingestion — data flow

**Planned (M7), not built.** Done when: a pasted link to a public FB/IG/Threads post plus typed place facts becomes a pending submission with duplicate suggestions in `/admin/queue`.

## 1. Paste-a-link import

```mermaid
sequenceDiagram
  actor S as Staff
  participant UI as /admin/imports (planned)
  participant SVC as Import service (planned)
  participant EX as extractIdentifiers (existing)
  participant FM as findMatches (existing)
  participant DB as Postgres

  S->>UI: link to a public post
  S->>UI: type place facts: name, destination, category, pin, place's own page / website / phone
  UI->>SVC: requireCan(...) then import
  SVC->>SVC: platform from URL host (facebook / instagram / threads / other)
  SVC->>EX: place facts only (not the post URL's author)
  EX-->>SVC: identifiers (facebook_url, instagram_handle, threads_handle, website_domain, phone)
  SVC->>FM: name, lat/lng, identifiers, destinationId
  FM-->>SVC: candidates with reasons
  SVC->>DB: TX insert source_imports(platform, url, created_by_id) — no raw text/media
  SVC->>DB: insert submissions(kind new_place, origin import, payload, staff_id, source_import_id, match_candidates) + audit
  SVC-->>UI: submission waiting in the queue
```

Notes:
- Nothing is fetched from the platform; all content is what the staff member pastes or types.
- No personal data: the poster's and commenters' names, handles, photos and text are not stored (RA 10173). A post URL often identifies the **author**, not the place (a Threads post URL yields the author's handle), so identifiers come from the place facts only.
- The source link stays in `source_imports` for staff review and is never shown publicly.

## 2. Review

The submission is reviewed in `/admin/queue` like a community suggestion: approve as a new place (with overrides), merge into a duplicate, or reject with a note. See [moderation data flow §5](../moderation/data-flow.md#5-community-submission-queue).

## 3. Photos

Photos from a post are **not** imported. A photo may be added later through the normal photo flow only with the owner's permission (rights tick, `credit`, `source_url`); it stays `pending` until approved.
