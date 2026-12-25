# Places — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (no login) | Read approved places in active destinations; suggest a place or an edit, report a problem (see [community-submissions](../community-submissions/README.md)) | Lists, detail page, Navigate, Add to plan, Suggest an edit | Never sees pending/rejected/hidden/merged places. Never writes `places` directly: suggestions become places only when staff approve them. `createPlace` with a non-staff actor and `approve: true` throws `PlaceValidationError`. |
| Moderator | `place.edit`, `place.approve` (scoped actions) | `/admin/places` list, new-place form, detail page with status actions, merge and history | Only places in destinations they may edit (all while they have no `staff_scopes` rows). Cannot manage destinations, categories or staff. |
| Admin | Everything | Same | Never limited by scopes |
| System | `CreateActor { type: "system" }` | — | For future jobs/imports; always creates `pending`; audit records `actor_type = system` |

## Permission gates

| Action | Needs (for the place's destination) | Where checked |
|---|---|---|
| See the Places nav link, the list, the new-place form | `place.edit` somewhere (`canAnywhere`) | `AdminShell`, `requireCanAnywhere("place.edit")` in `page.tsx`, `new/page.tsx`; rows filtered by `editableDestinations` |
| Open `/admin/places/<id>` | `place.edit` | `[id]/page.tsx` (404 otherwise) |
| Create a place | `place.edit` | `createPlaceAction` (`requireCan`) and `createPlace` |
| Create and approve | `place.edit` + `place.approve` | same |
| Edit details | `place.edit` | `updatePlaceAction` and `updatePlace` |
| Approve, reject, hide, unhide, re-open | `place.approve` | `placeStatusAction` and the service functions; the status card says "You can edit this place but not change its status." without it |
| Merge | `place.approve` in **both** destinations | `mergePlaceAction` and `mergePlaces`; `searchMergeTargets` lists only in-scope places |
| Live duplicate check | `place.edit` somewhere | `checkDuplicates`; it shows other places' names, and links only those the staff member may open (`canOpen`) |
| Manage a place's photos | `place.edit` or `photo.approve` | `/admin/places/<id>/photos` (see [photos](../photos/roles.md)) |

- Rules live in `can(staff, action, { destinationId })` (`web/src/lib/permissions.ts`). Server actions call `requireCan()` (`web/src/lib/auth/session.ts`, 404 when denied) before the service.
- **The place service checks permissions itself.** Every function takes the `StaffActor` and runs `can()` against the place's destination, throwing `PlacePermissionError` when denied, so a caller that forgets its own check (queue, a future import job) still can't act outside the staff member's scope. Submission review maps `PlacePermissionError` to its own "forbidden" error.
- For a moderator with scope rows every check fails closed without a `destinationId`.

## UI differences

- Without `place.approve` for the destination, the detail page hides the status buttons and the merge panel, and the new-place form hides "Save and approve".
- Moderators and admins see the same screens; admins are never limited by scope.
