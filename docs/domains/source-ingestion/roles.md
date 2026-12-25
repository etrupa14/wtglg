# Source ingestion — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Admin | Run imports, review imported submissions | Imports screens, queue, the source link | None |
| Moderator | Run imports, review imported submissions | Imports screens, queue, the source link | Scoped destinations apply: only their destinations can be imported into, and the list shows only imports they made or that contain a place in their destinations |
| Guest | None | Only approved results; never the source link | Guests can't import; they use community submissions (`/suggest`) |
| System | None | — | No automated fetchers of posts; the Page prefill runs only when a staff member clicks the button |

## Permission gates

`import.create` in `web/src/lib/permissions.ts` (admin and moderator, destination-scoped, tested in `permissions.test.ts`). It gates the screens, the live checks, the Facebook fetch and `createImport` (per place, against its destination). Reviewing imported submissions uses `submission.review`; approving goes through the place service's own checks.

`source_imports.created_by_id` records the staff member who pasted the link.
