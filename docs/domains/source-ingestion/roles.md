# Source ingestion — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Admin | _Planned_: run imports, review imported submissions | Imports screen, queue | — |
| Moderator | _Planned_: run imports (plan lists "Imports from FB groups..." as a staff route), review imported submissions | Imports screen, queue | Scoped destinations apply to review |
| Guest | None | Only approved results | Guests can't import; they use community submissions |
| System | _Later_: automated fetchers | — | Only where platform terms allow; audit as `system` |

## Permission gates

No import-specific action exists in `web/src/lib/permissions.ts` yet. Options when M7 is built: reuse `place.edit` (both roles) or add `import.create`. Reviewing imported submissions uses `submission.review` / `place.approve` like every other source.

`source_imports.created_by_id` records the staff member who pasted the link.
