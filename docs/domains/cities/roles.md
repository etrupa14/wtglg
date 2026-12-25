# Cities (destinations) — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest | Read | Active destinations with ≥1 approved place: picker, quick picks, `/<slug>` | Inactive or empty destinations 404 |
| Moderator | None on destinations | — | `/admin/destinations` and `/admin/categories` return 404 (`requireCan` → `notFound()`) |
| Admin | `destination.manage`, `category.manage` | All destinations including hidden, with slug, kind, province, group, status, order | Must be `active` staff |

## Permission gates

- `destination.manage` and `category.manage` are admin-only and **not scoped** (`web/src/lib/permissions.ts`): a moderator never gets them, even with scope rows (test "never grants admin-only actions through scopes").
- Every page and action calls `requireCan(...)` server-side; `web/src/proxy.ts` only does an optimistic cookie check for `/admin/*`.

## Moderator scopes per destination (prepared, not used)

`staff_scopes (staff_id, destination_id)` exists and `loadStaff` reads it into `scopedDestinationIds`. Rules in `can()`:

- No rows → all destinations (today's behaviour for every moderator).
- Rows present → scoped actions (`place.edit`, `place.approve`, `photo.approve`, `submission.review`) are allowed only when the target `destinationId` is in the list. Calls without a `destinationId` are denied (fail closed); "can they do this anywhere" is `canAnywhere()`, used for menus and list pages.
- Admins ignore scopes.

There is no UI to add scope rows; limiting a moderator later is rows + UI, no call-site changes (plan §2 "Moderator scopes").
