# Photos

> Photos sell a place. Anyone (staff or, later, an anonymous guest) can upload a photo of a place, but only after confirming they took it or have the owner's permission. Every upload starts **pending**, is stripped of location metadata and resized into fast WebP variants, and appears publicly only after the admin or a moderator approves it. Each place can have one cover photo, and every public photo shows its credit.

## Status

| Ticket | Description | Status |
|---|---|---|
| _(no ticket)_ M4 | Backend core: presigned upload, rights check, HEAD re-check, sharp processing, `photo.process` queue, approve/reject, one cover per place | 🚧 In progress (backend built and tested) |
| _(no ticket)_ M4 | Staff upload UI and approval screens | ❌ Not implemented |
| _(no ticket)_ M4 | Public photo strip with credits on the place page | ✅ Live |
| _(no ticket)_ | Sample photos from Wikimedia Commons, hotlinked with attribution | ✅ Live (sample data) |
| _(no ticket)_ M6 | Guest photo submissions through the moderation queue | 📋 Planned |
| _(no ticket)_ | Blur-up placeholder in the UI (stored, not yet rendered) | ❌ Not implemented |
| _(no ticket)_ | HEIC uploads | ❌ Not implemented (sharp prebuilt binaries can't decode HEIC) |
| _(backlog 2026-12-25)_ | Photo collage place cards | 📋 Planned |

## Apps involved

| App | Role in this feature |
|---|---|
| `web` (Next.js) | Intake service, image processing, pg-boss worker (inside the Node server), public rendering |
| Amazon S3 / S3Mock | Private originals and public WebP variants |
| CloudFront | Serves `public/*` only |
| Postgres | `photos` rows, pg-boss queue (`pgboss` schema), audit log |

## Docs

- [Architecture](./architecture.md) — component map and file locations
- [Data flow](./data-flow.md) — upload, processing, approval, display
- [Roles](./roles.md) — who can upload, approve and see what
- [Business rules](./business-rules.md) — rules, edge cases, decisions
- [Configuration](./configuration.md) — env vars, limits, queue settings
- [Troubleshooting](./troubleshooting.md) — failure modes and debugging

## Related domains

- [moderation](../moderation/README.md) — approve/reject of photos belongs to the single approval queue
- [community-submissions](../community-submissions/README.md) — guest photo uploads (M6)
- [guest-sessions](../guest-sessions/README.md) — `submitted_by_guest_id` needs a server-side guest row
- [places](../places/README.md) — every photo belongs to one place; deleting a place cascades its photos
- [discovery](../discovery/README.md) — place cards and the place page render approved photos
- [staff-access](../staff-access/README.md) — `photo.approve` permission
