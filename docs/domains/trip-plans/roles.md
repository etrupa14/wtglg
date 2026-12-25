# Trip plans — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (visitor, owner) | Full control of their plans: edited in their browser, backed up on the server under their `wtg_guest` cookie | My plans, plan detail, notes, route buttons, share link | Plans follow the browser (localStorage + cookie); no cross-device sync; clearing both loses access except via share links |
| Guest (link recipient) | Read-only view of a shared plan (`/p/<token>` or a legacy `/plans/shared` link); can save a copy | Name, stops that still resolve to approved places in active destinations, and (token links) the owner's notes | Cannot edit the owner's plan; the copy is independent; never sees the owner's guest identity |
| Moderator / Admin | Same as any visitor | — | No staff view or admin tools for plans |

## Permission gates

No staff permissions are involved (`web/src/lib/permissions.ts` doesn't cover plans). Ownership is the guest cookie: `syncPlansAction` reads the guest id from the httpOnly `wtg_guest` cookie only, and `syncPlans`/`deletePlan` only touch rows where `plans.guest_id` matches (checked before and inside the SQL statement). Viewing needs only the share token (unguessable, 22 characters); a token page shows no guest data.

## Flag scoping

No feature flags.
