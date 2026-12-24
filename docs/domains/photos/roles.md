# Photos — roles

| Role | Access | What they see | Restrictions |
|---|---|---|---|
| Guest (visitor) | Views approved photos; (planned M6) uploads photos that go to review | Approved photos of approved places in active destinations, with credit and source link | Never sees pending/rejected photos. Upload needs `submittedBy.guestId` pointing to an existing `guests` row, which nothing creates yet (see [guest-sessions](../guest-sessions/README.md)) |
| Moderator | Uploads, approves/rejects, sets cover | Will see the queue once the admin UI exists | `photo.approve` is destination-scoped; empty scope = all destinations (today's behaviour) |
| Admin | Same as moderator, never scope-limited | Same | — |
| System (pg-boss worker) | Processes originals into variants | — | Never changes status |

## Permission gates

- `photo.approve` in `web/src/lib/permissions.ts`: roles admin + moderator, `scoped: true`. Only `active` staff pass `can()`.
- `setPhotoStatus` / `setCoverPhoto` take `{ staffId }` and audit it, but **do not call `can()` themselves**; the future server action or route must.
- Every upload, whoever makes it, needs the rights confirmation and starts pending — staff uploads are not auto-approved (`requestPhotoUpload` always inserts `status: "pending"`).

## Role-based UI differences

None yet: there is no upload or approval UI. Visitors only see the public strip on the place page.
