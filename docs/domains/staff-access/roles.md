# Staff access — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Admin (`role = admin`, `status = active`) | All admin screens and all actions | Nav: Places, Review; Settings gear → Destinations, Categories, Staff | Can't change their own role or disable themselves, and the last active admin can't be demoted or disabled. Never limited by `staff_scopes` |
| Moderator (`role = moderator`, `status = active`) | Content work: places, photos, queue | Nav: Places, Review | Admin-only pages return 404. Limited to scoped destinations once `staff_scopes` rows exist (none today = all destinations); a scoped moderator is denied any check that doesn't name the destination |
| Collaborator (`role = collaborator`, `status = active`) | Adds places as drafts and photos to them | Nav: Places ("Your places", only the ones they added) | Can't publish, approve or review. Can change a place only while they are its creator **and** it is `pending`; afterwards they can open it but not change it. New neighbourhood names are kept as area text for the reviewer. Other staff pages return 404 |
| Invited staff (`status = invited`) | Can request and use a sign-in link | — (becomes active on first sign-in) | `can()` denies everything while invited |
| Disabled staff (`status = disabled`) | None | Sign-in form behaves as for any address, but no email arrives | No link sent, no session created, existing sessions deleted when disabled |
| Visitor / guest | Public app only | — | No staff row → no link; `/admin/*` redirects to sign-in |
| System | Bootstrap only | — | Audit `actor_type = system` for `staff.bootstrap` |

## Permission gates — `can(staff, action, { destinationId })` and `canAnywhere(staff, action)`

Source: `web/src/lib/permissions.ts` (tests: `permissions.test.ts`).

| Action | Admin | Moderator | Scoped by destination |
|---|---|---|---|
| `place.contribute` (the only one collaborators have) | ✅ | ✅ | yes |
| `staff.manage` | ✅ | ❌ | no |
| `destination.manage` | ✅ | ❌ | no |
| `category.manage` | ✅ | ❌ | no |
| `place.edit` | ✅ | ✅ | yes |
| `place.approve` | ✅ | ✅ | yes |
| `photo.approve` | ✅ | ✅ | yes |
| `submission.review` | ✅ | ✅ | yes |

Ownership: `canEditPlace(staff, place)` = `place.edit`, or `place.contribute` on your own pending place. `canViewPlace` is the same without the pending condition. `updatePlace` checks it on the locked row; photo upload and photo details use it too.

What each content action covers:

| Action | Covers |
|---|---|
| `place.contribute` | Add a place as a draft; list, edit and add photos to your own drafts |
| `place.edit` | List and edit any place; staff photo upload; edit photo caption/credit/source |
| `place.approve` | Create-and-approve; approve, reject, hide, unhide, re-open a place; merge (needed in both destinations) |
| `photo.approve` | Photo review page; approve/reject/pending, set cover, re-process; edit photo details |
| `submission.review` | Queue list and detail; approve (with overrides) or reject suggestions, edits and reports. Approving also runs the place service, which checks `place.edit` / `place.approve` itself |

Evaluation order of `can()`:
1. No actor, or `status !== "active"` → false (even for admins).
2. Role not in the rule's roles → false. (Steps 1–2 are `canAnywhere()`.)
3. Action not scoped, or actor is admin → true.
4. Moderator with **no scope rows → true (all destinations)**.
5. No `destinationId` given → **false** (fails closed).
6. Otherwise true only if `destinationId` is in the moderator's scopes.

`canAnywhere(staff, action)` answers "may they do this in at least one destination": use it for nav links and list pages (which then filter rows by scope), never to authorise a change to one record.

Scopes can never grant an admin-only action.

## Where gates are applied

| Surface | Gate |
|---|---|
| `/admin/*` (proxy) | Session cookie present (optimistic only) |
| Every console page | `requireStaff()` in `AdminShell`, plus `requireCan(<action>)` or `requireCanAnywhere(<action>)` in the page |
| `/admin/queue`, `/admin/queue/<id>` | `requireCanAnywhere("submission.review")`; each decision checked with `can("submission.review", { destinationId })` in `web/src/lib/submissions/review.ts` |
| `/admin/photos` | `requireCanAnywhere("photo.approve")`; rows filtered by `can()`; actions `requireCan("photo.approve", { destinationId })` |
| `/admin/places`, `/admin/places/new` | `requireCanAnywhere("place.contribute")`; destinations filtered by `can()`; without `place.edit` only your own places are listed |
| `/admin/places/<id>` | `canViewPlace` (404 otherwise), the editor needs `canEditPlace`; status and merge controls need `place.approve` |
| `/admin/places/<id>/photos` | `canViewPlace`, or `photo.approve` for the destination; upload needs `canEditPlace` |
| `/admin/destinations`, its actions | `destination.manage` |
| `/admin/categories`, its actions | `category.manage` |
| `/admin/staff`, its actions | `staff.manage` (page/action) and again inside `inviteStaff` / `changeRole` / `setDisabled` |
| Add a place | MVP: `/admin/places/new` takes a Facebook Page link first (any staff with `place.edit`); "Publish" only with `place.approve`. Imports (`/admin/imports`) and manual add are hidden for now. |
| Nav links | Filtered in `AdminShell`: `canAnywhere()` for Places and Review, `can()` for the Settings gear and the links on `/admin/settings`. `/admin/queue`, `/admin/photos` and `/admin/imports` still work but are no longer in the nav; `/admin/review` lists all of them in one place |
| Place service | Every function takes the `StaffActor` and checks `can()` for the place's destination (`PlacePermissionError`) — `web/src/lib/places/service.ts` |
| Photo services | Checked inside `web/src/lib/photos/intake.ts` and `admin.ts` with the place's `destinationId` (`photo.approve`, `place.edit`) |
| Submission review | `web/src/lib/submissions/review.ts` (`SubmissionForbiddenError`) |
| `/api/auth/*` | better-auth `rateLimit` per IP in production (see [business rules](./business-rules.md) BR-18a) |

Unauthorised staff get a **404**, not a 403, so admin-only pages aren't advertised.

## Flag scoping

No feature flags. Destination scoping is per staff member via `staff_scopes`; with no rows it is a no-op, which is the deliberate launch behaviour ("moderators cover all destinations, with scopes prepared" — `docs/plans/mvp-build-plan.md` §2, §7).
