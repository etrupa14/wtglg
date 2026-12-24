# Trip plans — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (visitor, owner) | Full control of plans stored in their own browser | My plans, plan detail, route buttons, share link | Plans exist only on that browser/device; clearing site data loses them |
| Guest (link recipient) | Read-only view of a shared plan; can save a copy | Stops that still resolve to approved places in active destinations | Cannot edit the owner's plan; the copy is independent |
| Moderator / Admin | Same as any visitor | — | No staff view of plans; no server data exists |

## Permission gates

None. There is no authentication or server API for plans; ownership is "it's in your localStorage". Anyone with a share URL can view it — the URL contains only place references and a name.

## Flag scoping

No feature flags.
