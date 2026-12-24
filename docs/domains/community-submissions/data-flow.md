# Community submissions — data flow

**Everything here is planned (M6)** unless marked existing.

## 1. Guest suggests a new place

```mermaid
sequenceDiagram
  actor G as Guest
  participant P as /submit (planned)
  participant A as Guest API (planned)
  participant RL as Rate limit (planned)
  participant FM as findMatches (existing)
  participant DB as Postgres

  G->>P: name, destination, category, pin, address, links
  P->>A: submit
  A->>A: resolve guest from signed cookie; create guests row lazily
  A->>RL: check guest (and IP) quota
  alt over limit
    A-->>G: "Try again later"
  else
    A->>FM: name, lat/lng, address, identifiers
    FM-->>A: candidates (score, reasons)
    A->>DB: insert submissions(kind new_place, origin community, payload, guest_id, match_candidates)
    A->>DB: audit (actor guest)
    A-->>G: "Thanks — a moderator will review it"
  end
```

The guest form may also show "Is it one of these?" using the same candidates, so obvious duplicates become an edit or photo for the existing place instead.

## 2. Guest suggests a photo (pipeline exists)

1. Planned API creates a `submissions` row (`kind = photo`, `place_id`).
2. Existing `requestPhotoUpload({ placeId, contentType, sizeBytes, submittedBy: { guestId }, rightsConfirmed: true, credit?, caption? })` creates a `pending` photo and returns a presigned PUT URL; without the rights tick it throws `rights_required`.
3. Browser uploads directly to storage; `confirmPhotoUploaded` checks the object and queues processing (resized WebP, metadata stripped).
4. The photo stays `pending` until a moderator calls `setPhotoStatus(..., "approved")`.

## 3. Guest suggests an edit or reports a problem

`kind = edit` stores a patch in `payload` against `place_id`; `kind = report` stores a reason. Whether guests may suggest edits in the MVP is still open (plan §7 Q2).

## 4. Moderator decision

```mermaid
sequenceDiagram
  actor M as Moderator
  participant Q as /admin/queue (planned)
  participant S as place / photo services (existing)
  participant DB as Postgres

  M->>Q: open submission (proposed data + candidates)
  alt approve as new place
    Q->>S: createPlace(payload, staff actor, approve) 
  else merge into existing
    Q->>S: apply to chosen place (identifiers, photos, edit)
  else approve edit / photo
    Q->>S: updatePlace / setPhotoStatus(approved)
  else reject
    Q->>S: rejectPlace / setPhotoStatus(rejected) if a pending record exists
  end
  Q->>DB: submissions.status, reviewed_by_id, reviewed_at, decision_note
```

The guest sees the result only by the place or photo appearing publicly; no notifications are planned (guests have no email).
