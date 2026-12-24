# Moderation — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Admin | Approve / reject / merge places, approve photos, review the queue, everywhere | Queue (placeholder today), Places | None beyond being `active` |
| Moderator | Same moderation actions as admin | Queue, Places | Only on destinations in their `staff_scopes`; **no rows = all destinations** (launch behaviour). Can't manage staff, destinations or categories |
| Guest | None; their contributions wait in the queue | Only approved places and approved photos in active destinations | Can't approve anything; `createPlace` refuses `approve: true` for non-staff |
| System | Reserved for automated actors (e.g. future importers) | — | Audit `actor_type = system` |

## Permission gates

| Action | Used for | Roles | Scoped |
|---|---|---|---|
| `submission.review` | Seeing and working the queue (`/admin/queue`, nav link) | admin, moderator | yes |
| `place.approve` | Approve / reject / merge places | admin, moderator | yes |
| `photo.approve` | Approve / reject photos, set cover | admin, moderator | yes |
| `place.edit` | Edit place details (`/admin/places`) | admin, moderator | yes |

Pass the place's `destinationId` when checking a specific item so a scoped moderator is limited correctly; omit it only for "can they see the queue at all".

## Role-based UI

- Both roles see the Queue and Places links; only admins see Destinations, Categories and Staff.
- Planned: a scoped moderator's queue lists only submissions for their destinations.
