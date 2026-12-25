# Guest sessions — data flow

## 1. First attributed write creates the guest

```mermaid
sequenceDiagram
  participant V as Visitor
  participant A as Server Action (plans sync / photo / suggest)
  participant G as lib/guests/session
  participant DB as Postgres

  V->>A: browse pages (no cookie needed, nothing created)
  V->>A: first write (save plan, upload photo, suggest/edit/report)
  A->>A: per-IP check (and honeypot for suggestions)
  A->>G: ensureGuest()
  G->>G: read wtg_guest cookie, must be a v4 UUID
  alt cookie names an existing guests row
    G->>DB: update guests.last_seen_at = now
  else missing, malformed or unknown
    G->>DB: insert guests () returning id
    G-->>V: Set-Cookie wtg_guest=<uuid>; HttpOnly; SameSite=Lax; Secure (prod); Max-Age 1 year
  end
  G-->>A: guestId
  A->>DB: write plans / submissions / photos with guest_id; audit actor guest
```

- Pages and read-only syncs call `getGuestId()`, which only reads the cookie and checks the row; it never sets a cookie.
- The guest id never comes from the request body.

## 2. Who uses the guest

| Caller | Guest call | Limits | What is attributed |
|---|---|---|---|
| `syncPlansAction` (`web/src/app/plans/actions.ts`) | `getGuestId()` for read-only syncs; `ensureGuest()` when there is something to write | New guests 20 per IP per 10 min; plan writes 60/min per guest; ≤ 100 plans per guest | `plans.guest_id` (owner) |
| `requestPhotoUpload` / `confirmPhotoUpload` (`web/src/app/[city]/[place]/photo-actions.ts`) | `ensureGuest()` | 10 requests/hour per IP and 10/hour per guest | `photos.submitted_by_guest_id`; only that guest can confirm |
| `suggestPlace`, `suggestEdit`, `reportPlace` (`web/src/app/suggest/actions.ts`) | `ensureGuest()` (after the honeypot check for place and edit suggestions) | 5 per 24 h per guest (database count), 20/day per IP | `submissions.guest_id`; audit `submission.create` with actor `guest` |

## 3. Returning visitor

```mermaid
sequenceDiagram
  participant V as Visitor
  participant S as plans/store (browser)
  participant A as syncPlansAction
  participant G as lib/guests/session
  participant DB as Postgres

  V->>S: open the site again (cookie sent automatically)
  S->>A: sync on load
  A->>G: getGuestId() (or ensureGuest() if there are local changes)
  G->>DB: guests row exists?
  A->>DB: listPlans(guestId)
  A-->>S: the guest's plans → merged into localStorage (restores plans if localStorage was cleared)
```

- Cookie lost: the visitor becomes a new guest on the next write; earlier server plans are reachable only via their share links.
- Later: an account login will claim the guest's plans (not implemented).
