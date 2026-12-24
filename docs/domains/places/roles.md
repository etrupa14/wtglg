# Places — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (no login) | Read approved places in active destinations | Lists, detail page, Navigate, Add to plan | Never sees pending/rejected/hidden/merged places. Cannot approve: `createPlace` with `{ type: "guest", approve: true }` throws `PlaceValidationError`. Guest creation (always pending) arrives with community submissions (M6). |
| Moderator | `place.edit`, `place.approve` (scoped actions) | `/admin/places` stub today | Across all destinations while `staff_scopes` is empty. Cannot manage destinations, categories or staff. |
| Admin | Everything | Same | Never limited by scopes |
| System | `Actor { type: "system" }` | — | For jobs/imports; audit records `actor_type = system` |

## Permission gates

- `can(staff, "place.edit" | "place.approve", { destinationId })` in `web/src/lib/permissions.ts`; pages and actions use `requireCan()` from `web/src/lib/auth/session.ts` (404 when denied).
- **The place service does not check permissions.** It trusts its caller and only records the actor. Any server action that calls `createPlace` / `updatePlace` / `approvePlace` / `mergePlaces` must call `requireCan(..., { destinationId })` first, passing the place's destination so scoped moderators work once scopes are used. For a merge across destinations, check both.
- `approve: true` on create is honoured only for `actor.type === "staff"`.

## UI differences

Only the stub `/admin/places` page exists (gated by `place.edit`). There is no role-specific places UI yet.
