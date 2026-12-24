# Staff access — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Admin (`role = admin`, `status = active`) | All admin screens and all actions | Nav: Queue, Places, Destinations, Categories, Staff | Can't change their own role or disable themselves. Never limited by `staff_scopes` |
| Moderator (`role = moderator`, `status = active`) | Content work: places, photos, queue | Nav: Queue, Places | Admin-only pages return 404. Limited to scoped destinations once `staff_scopes` rows exist (none today = all destinations) |
| Invited staff (`status = invited`) | Can request and use a sign-in link | — (becomes active on first sign-in) | `can()` denies everything while invited |
| Disabled staff (`status = disabled`) | None | Sign-in form behaves as for any address, but no email arrives | No link sent, no session created, existing sessions deleted when disabled |
| Visitor / guest | Public app only | — | No staff row → no link; `/admin/*` redirects to sign-in |
| System | Bootstrap only | — | Audit `actor_type = system` for `staff.bootstrap` |

## Permission gates — `can(staff, action, { destinationId })`

Source: `web/src/lib/permissions.ts` (tests: `permissions.test.ts`).

| Action | Admin | Moderator | Scoped by destination |
|---|---|---|---|
| `staff.manage` | ✅ | ❌ | no |
| `destination.manage` | ✅ | ❌ | no |
| `category.manage` | ✅ | ❌ | no |
| `place.edit` | ✅ | ✅ | yes |
| `place.approve` | ✅ | ✅ | yes |
| `photo.approve` | ✅ | ✅ | yes |
| `submission.review` | ✅ | ✅ | yes |

Evaluation order:
1. No actor, or `status !== "active"` → false (even for admins).
2. Role not in the rule's roles → false.
3. Action not scoped, or actor is admin → true.
4. Moderator with **no scope rows → true (all destinations)**.
5. No `destinationId` given → true ("can they do this anywhere", e.g. to show the queue).
6. Otherwise true only if `destinationId` is in the moderator's scopes.

Scopes can never grant an admin-only action.

## Where gates are applied

| Surface | Gate |
|---|---|
| `/admin/*` (proxy) | Session cookie present (optimistic only) |
| Every console page | `requireStaff()` in `AdminShell`, plus `requireCan(<action>)` in the page |
| `/admin/queue` | `submission.review` |
| `/admin/places` | `place.edit` |
| `/admin/destinations`, its actions | `destination.manage` |
| `/admin/categories`, its actions | `category.manage` |
| `/admin/staff`, its actions | `staff.manage` (page/action) and again inside `inviteStaff` / `changeRole` / `setDisabled` |
| Nav links | Filtered by `can()` in `AdminShell` |

Unauthorised staff get a **404**, not a 403, so admin-only pages aren't advertised.

## Flag scoping

No feature flags. Destination scoping is per staff member via `staff_scopes`; with no rows it is a no-op, which is the deliberate launch behaviour ("moderators cover all destinations, with scopes prepared" — `docs/plans/mvp-build-plan.md` §2, §7).
