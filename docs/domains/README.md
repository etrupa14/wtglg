# Knowledge library

Business domains of this codebase. Each folder explains one concept for both product and engineering: what it does, who uses it, how the code implements it, and the rules behind it.

Start with a domain's `README.md`. Docs are background, not the spec — the ticket and the current code win.

**Product in one line:** a community-driven places app. Visitors pick a city, browse places, view photos, open Google Maps navigation and build trip plans without logging in. Every place, edit and photo — whether added by staff, submitted by the community or imported from social sources — is held for approval by the admin or appointed moderators.

**Planned stack:** mobile-first web app (PWA) + admin screens, Next.js full stack, Postgres/PostGIS, hosted on AWS (EC2 + S3 + CloudFront). Plan: `docs/plans/mvp-build-plan.md`.

| Domain | Summary | Status | Last updated |
|---|---|---|---|
| places | Canonical place records: name, address, coordinates, city, category, hours, links, status | 📄 Documented | 2026-12-25 |
| place-identity | Detecting existing places: slug, normalised name/address, proximity, external IDs (Google place ID, FB/IG/Threads URLs), merges | 📄 Documented | 2026-12-25 |
| moderation | Single approval queue for new places, edits and photos; approve, reject or merge; audit trail | 📄 Documented | 2026-12-25 |
| photos | Photo upload and import, storage, approval, cover photo, attribution | 📄 Documented | 2026-12-25 |
| community-submissions | Places, edits and photos submitted by anonymous visitors, with rate limits; all held for approval | 📄 Documented | 2026-12-25 |
| source-ingestion | Importing candidate places from FB groups, Instagram, Threads (paste-a-link first, scrapers behind it) | 📄 Documented | 2026-12-25 |
| discovery | "Where are you going?" city picker home, place lists, filters, place detail page | 📄 Documented | 2026-12-25 |
| trip-plans | Saving places to a plan, ordering them, Google Maps route link | 📄 Documented | 2026-12-25 |
| guest-sessions | Persistent anonymous device ID so returning visitors keep their plans; upgrade path to accounts | 📄 Documented | 2026-12-25 |
| staff-access | Admin and appointed moderator roles, permissions, admin screens | 📄 Documented | 2026-12-25 |
| cities | Destinations (Philippines first: cities, municipalities, islands) that drive the picker and group places | 📄 Documented | 2026-12-25 |

Status: 📄 Documented · ⚠️ Stale (code changed since last update) · ❌ Not documented
