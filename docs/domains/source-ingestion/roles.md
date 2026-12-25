# Source ingestion — roles

Imports are planned (M7), not built.

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Admin | _Planned_: run imports, review imported submissions | Imports screen, queue, the source link | — |
| Moderator | _Planned_: run imports (TBD), review imported submissions | Imports screen, queue, the source link | Scoped destinations apply |
| Guest | None | Only approved results; never the source link | Guests can't import; they use community submissions (`/suggest`) |
| System | None | — | No automated fetchers (platform terms, privacy) |

## Permission gates

No import-specific action exists in `web/src/lib/permissions.ts` yet. Options when M7 is built: reuse `place.edit` (both roles) or add `import.create`. Reviewing imported submissions uses `submission.review` like every other queue item, and approving one goes through the place service's `place.edit` / `place.approve` checks.

`source_imports.created_by_id` records the staff member who pasted the link.
