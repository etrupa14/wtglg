# Knowledge library

Business domains of this codebase. Each folder explains one concept for both product and engineering: what it does, who uses it, how the code implements it, and the rules behind it.

Start with a domain's `README.md`. Docs are background, not the spec — the ticket and the current code win.

**Product in one line:** a community-driven places app. Visitors pick a city, browse places, view photos, open Google Maps navigation and build trip plans without logging in. Every place, edit and photo — whether added by staff, submitted by the community or imported from social sources — is held for approval by the admin or appointed moderators.

**Planned stack:** mobile-first web app (PWA) + admin screens, Next.js full stack, Postgres/PostGIS, hosted on AWS (Lightsail + S3 + CloudFront). Plan: `docs/plans/mvp-build-plan.md`.

| Domain | Summary | Status | Last updated |
|---|---|---|---|
| places | Canonical place records: name, address, coordinates, city, category, hours, links, tags, status; the staff place editor | 📄 Documented | 2026-12-26 |
| place-identity | Detecting existing places: slug, normalised name/address, proximity, external IDs (Google place ID, FB/IG/Threads URLs), merges | 📄 Documented | 2026-12-26 |
| moderation | Review queue for community suggestions, edits and reports; place status changes (approve, reject, hide, unhide, re-open, merge); photo review; audit trail | 📄 Documented | 2026-12-26 |
| photos | Photo upload and import, storage, approval, cover photo, attribution | 📄 Documented | 2026-12-26 |
| community-submissions | Places, edits and problem reports submitted by anonymous visitors, with rate limits; all held for approval (visitor photos go through the photos domain) | 📄 Documented | 2026-12-26 |
| source-ingestion | Built (M7): staff paste a link to a public post (Facebook, Instagram, Threads) and record place facts only, into the review queue; optional Facebook Page prefill through the official Graph API. No scraping | 📄 Documented | 2026-12-26 |
| discovery | "Where are you going?" city picker home, place lists, filters, place detail page | 📄 Documented | 2026-12-26 |
| trip-plans | Saving places to a plan, ordering them, notes, Google Maps route links, background sync to the server and share links | 📄 Documented | 2026-12-26 |
| guest-sessions | Anonymous `wtg_guest` cookie that ties plans, suggestions and photo uploads to a visitor and drives per-guest limits; upgrade path to accounts | 📄 Documented | 2026-12-26 |
| staff-access | Admin and appointed moderator roles, permissions, admin screens | 📄 Documented | 2026-12-26 |
| cities | Destinations (seeded: the 25 densest Luzon and Visayas cities) that drive the picker and group places | 📄 Documented | 2026-12-26 |
| business-consent | "Ask the business": private preview links that ask a business for permission to list it and use its photos; answers recorded as proof, follow-ups in Review | 📄 Documented | 2026-12-26 |

Status: 📄 Documented · ⚠️ Stale (code changed since last update) · ❌ Not documented
