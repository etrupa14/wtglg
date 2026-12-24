# Guest sessions — data flow

## 1. Today: browser-only guest

```mermaid
sequenceDiagram
  participant V as Visitor
  participant UI as Add / plan components
  participant S as plans/store.update()
  participant LS as localStorage wtglg.v1

  V->>UI: first visit (no write yet)
  UI->>LS: read → { guestId: null, plans: [] }
  V->>UI: first plan change (add, create, copy)
  UI->>S: update(fn)
  S->>S: guestId = existing ?? crypto.randomUUID()
  S->>LS: write { guestId, plans }
  Note over LS: Same id on every later write; survives reloads and browser restarts
```

- Merely browsing never creates an id; the first plan write does.
- The id is not used by any code path yet: it is stored so plans can later be uploaded and claimed.
- Losing site data loses the id and the plans; there is no recovery except a share link (see trip-plans).

## 2. Planned (M5): server guest

From `docs/plans/mvp-build-plan.md` ("Guest sessions"):

```mermaid
sequenceDiagram
  participant V as Visitor
  participant App as Next server
  participant DB as Postgres

  V->>App: first request
  App-->>V: Set-Cookie: signed, httpOnly, 1-year guest UUID
  V->>App: first write (save plan / submit place or photo)
  App->>DB: insert guests row lazily (id = cookie UUID)
  App->>DB: insert plans / submissions / photos with guest_id
  V->>App: later visits
  App->>DB: update last_seen_at (planned column use)
  Note over App,DB: Later: account login claims the guest's plans
```

Not implemented: no cookie code, no `guests` inserts outside tests, no migration of the localStorage `guestId`/plans to the server.
