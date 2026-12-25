# Source ingestion — data flow

## 1. Paste-a-link import

```mermaid
sequenceDiagram
  actor S as Staff
  participant UI as ImportForm
  participant A as Server actions
  participant SVC as createImport
  participant FM as findMatches
  participant DB as Postgres

  S->>UI: link to a public post (platform badge shown while typing)
  UI->>A: checkPostUrl (debounced)
  A->>DB: earlier import of the same cleaned URL?
  A-->>UI: earlier import + its places, if any
  S->>UI: one block per place: name, destination, category, pin, area, description, business links
  UI->>A: checkImportDuplicates per block (debounced)
  A->>FM: name, pin, address, identifiers
  FM-->>UI: likely duplicates
  S->>UI: Send to the review queue
  UI->>A: createImportAction
  A->>SVC: createImport(staff, input)
  SVC->>SVC: validate all places, can(import.create) per destination
  SVC->>FM: matchCandidates per place
  SVC->>DB: TX lock URL, source_imports (platform, url; raw_text/raw_media empty)
  SVC->>DB: submissions (new_place, origin import, staff_id, source_import_id) + audit
  A-->>UI: redirect to /admin/imports
```

- Same cleaned URL imported before: refused with a link to the earlier import; "Import anyway" adds more places to that same `source_imports` row.
- Any validation, permission or destination problem rejects the whole import before anything is written.
- Nothing is fetched from the post link.

## 2. Facebook Page prefill (optional)

"Fetch details from Facebook" sits in each place block (uses its *Business Facebook page* box) and next to the link field (uses the link when it is a Facebook Page, fills Place 1).

1. `requireCanAnywhere("import.create")`, then a per-staff limit (30 per hour, process-local like the other limiters).
2. `parsePageLink`: `facebook.com/<name>`, `/profile.php?id=<n>`, `/pages/<name>/<id>`, `m.` / `www.` / `fb.com` variants, tracking stripped. Groups, posts, photos, reels, shares and `/people/...` profiles are refused with a message; the manual paste still takes post links.
3. One `GET https://graph.facebook.com/<version>/<id-or-username>?fields=name,about,category,category_list,location,single_line_address,phone,website,hours,link&appsecret_proof=...` with `Authorization: Bearer <app id>|<app secret>`, 5 s timeout, no redirects. The host is fixed and the path segment is a validated id or username, so no user-controlled URL is requested.
4. `mapPage`: name, description (`about`, <= 500), address, pin (only inside the Philippines), phone, website (first non-social one), hours as text ("Mon-Fri 08:00-17:00"), the page URL as the Facebook identifier, and Facebook's category as a hint only.
5. The form fills **empty fields only**, tints and lists the fields "From Facebook", and the duplicate check runs on the fetched name and pin. Staff edit and submit as usual.

Degraded paths (the form stays usable, staff type the facts): not configured ("Facebook fetch isn't set up yet"), permission missing (Page Public Metadata Access not approved), not found, rate limited, timeout / network error ("Facebook didn't return this page" / "didn't answer").

## 3. Review

The submission is reviewed in `/admin/queue` like any other: it shows "Imported from Facebook post" and, on the item page, the staff-only source link. Approve as a new place (with overrides; phone, website and hours are prefilled), merge into a duplicate, or reject with a note. See [moderation data flow](../moderation/data-flow.md#5-community-submission-queue).

## 4. Photos

Photos from posts or Pages are **not** imported (BR-5, BR-9). A photo may be added later through the normal photo flow with the owner's permission; it stays `pending` until approved.
