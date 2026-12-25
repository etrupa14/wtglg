# Community submissions — data flow

## 1. Guest suggests a new place

```mermaid
sequenceDiagram
  actor G as Guest
  participant P as /suggest
  participant A as suggestPlace (server action)
  participant S as submitNewPlace
  participant FM as findMatches
  participant DB as Postgres

  G->>P: destination, name, category, pin, area?, address?, why, links?
  P->>A: submit form
  alt honeypot "company" filled
    A-->>G: "Thanks" (nothing stored)
  else
    A->>A: ensureGuest() (creates guests row + wtg_guest cookie if needed)
    A->>S: input, guestId, { ip: clientIp(headers) }
    S->>S: validate (schema, pin parse, PH box, active destination, category)
    alt invalid
      S-->>G: field errors
    else
      S->>DB: count this guest's submissions in last 24 h (max 5)
      S->>S: per-IP limiter (max 20 / 24 h, in-process)
      alt over a limit
        S-->>G: "You've sent a lot of suggestions today..."
      else
        S->>FM: name, lat/lng, address, destinationId, identifiers from links
        FM-->>S: candidates (score, reasons)
        S->>DB: TX insert submissions(new_place, community, payload, guest_id, match_candidates) + audit submission.create (actor guest)
        S-->>G: "Thanks, we've got it"
      end
    end
  end
```

The pin comes from one of three inputs: the "I'm here now, use my location" button (browser geolocation, sent as `lat`/`lng` only with the form), pasted `lat, lng` text, or a pasted full Google Maps link (`!3d…!4d…` place pin, then `q`/`ll`/`query`/… parameters, then the `@lat,lng` viewport). Short links (`maps.app.goo.gl`, `goo.gl`, `g.co`, `share.google`) are rejected with a hint to open them and copy the full address; the server never fetches anything. The pin must be inside the Philippines box (lat 4.5–21.5, lng 116–127.5).

Limits are checked after validation, so a typo doesn't use up the allowance. The visitor is not shown the duplicate candidates; only staff see them.

## 2. Guest suggests an edit

1. The place page shows "Suggest an edit or report a problem" → `/suggest/edit?place=<destination>/<slug>`. Only approved places resolve; otherwise the page says it can't find the place and offers `/suggest`.
2. The form is prefilled with name, address, phone, website, opening hours and description, plus an optional "Correct pin" (Google Maps link or coordinates) and a note.
3. `suggestEdit` → `submitEdit(placeId, changes, guestId, { note, ip })`: validates, re-loads the place (must still be approved), keeps only fields that differ from the current values (an empty name is ignored), and the pin only if it moved. Nothing changed → "That's the same as what we already have." (no limit consumed).
4. Limits as above, then insert `kind = edit`, `place_id`, payload `{ changes, note }` + audit.

## 3. Guest reports a problem

1. Same page, second form: reason (`closed`, `duplicate`, `inappropriate`, `other`) and details (required for `other`).
2. `reportPlace` → `submitReport`: the place must be approved. If this guest already has a **pending** report for the same place and reason, its id is returned and nothing new is stored (no limit consumed).
3. Otherwise limits, then insert `kind = report`, payload `{ reason, note }` + audit.

## 4. Staff decision

```mermaid
sequenceDiagram
  actor M as Moderator / admin
  participant Q as /admin/queue/[id]
  participant R as lib/submissions/review.ts
  participant P as place service
  participant DB as Postgres

  M->>Q: open submission (submitted data, duplicates / current place)
  Q->>R: approve / reject / merge (staff actor)
  R->>DB: TX: lock submission FOR UPDATE, can(submission.review, destination), must be pending
  alt approve new_place
    R->>P: createPlace(payload + staff overrides, isCommunityPick, identifiers from links, approve: true)
  else approve edit
    R->>P: updatePlace(ticked/adjusted changes)
  else approve report
    R->>P: hidePlace (only if "Also hide this place" ticked)
  else merge new_place
    R->>P: fill empty description/area/address on target
    R->>DB: add link identifiers to target (skip ones owned elsewhere)
  else reject
    R->>R: note required
  end
  R->>DB: submissions.status, reviewed_by_id, reviewed_at, decision_note (+ place_id) + audit submission.approve|reject|merge
```

Details: [moderation data flow §5](../moderation/data-flow.md#5-community-submission-queue).

The guest sees the outcome only by the change appearing publicly. There are no notifications and no "my suggestions" page (guests have no email).
