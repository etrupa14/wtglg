# Moderation — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Admin | Approve / reject / hide / unhide / re-open / merge places, review photos, work the community queue, everywhere | Queue, Places (with History), Photos | None beyond being `active` |
| Moderator | Same moderation actions as admin | Queue, Places, Photos — lists filtered to their destinations | Only on destinations in their `staff_scopes`; **no rows = all destinations** (launch behaviour). Can't manage staff, destinations or categories |
| Guest | None; suggestions, edits, reports and photos wait for review | Only approved places and approved photos in active destinations | Can't approve anything; `createPlace` refuses `approve: true` for non-staff |
| System | Reserved for automated actors | — | Audit `actor_type = system` |

## Permission gates

| Action | Used for | Roles | Scoped |
|---|---|---|---|
| `submission.review` | Seeing and deciding queue items (`/admin/queue`, `/admin/queue/[id]`, nav link) | admin, moderator | yes |
| `place.approve` | Approve / reject / hide / unhide / re-open / merge places; approving a suggestion as a new place | admin, moderator | yes |
| `photo.approve` | Approve / reject photos, set cover, re-process (`/admin/photos`, place photos) | admin, moderator | yes |
| `place.edit` | Create and edit places; applying an approved edit suggestion | admin, moderator | yes |

The services check these themselves (place service → `PlacePermissionError`, photo service → `forbidden`, review service → `SubmissionForbiddenError`). Pass the place's `destinationId` when checking a specific item: for a moderator with scope rows, `can()` denies any scoped check without one (fails closed). To ask "can they see the queue at all" use `canAnywhere()` / `requireCanAnywhere()`, then filter the rows by scope. A queue item outside the reviewer's scope returns 404.

## Role-based UI

- Both roles see the Queue, Photos and Places links; only admins see Destinations, Categories and Staff.
- A scoped moderator's queue lists, tab counts, pending-photo and pending-place counts, the destination filter and merge-target search cover only their destinations.
