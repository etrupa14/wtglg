# Sending drafts from outside the admin

`POST /api/drafts` adds places as **drafts** (status `pending`), so descriptions written elsewhere (for example with an AI assistant) don't have to be pasted into the editor one by one. Staff check, add photos and publish as usual.

## Rules

- **Drafts only.** It can't read, edit, publish, verify or delete. Unknown fields (`status`, `authorVerified`, ...) are refused with a 400, and `createPlace` also refuses approval from a `system` actor.
- **One key**, `DRAFTS_KEY`, at least 32 characters. Not set or too short: the address answers 404, as it does for a wrong key. 10 tries a minute per address.
- Up to 20 places at a time. Each is saved or skipped on its own, with a reason: unknown city, category or tag, no readable pin, or a likely duplicate (`LIKELY_DUPLICATE`).
- A neighbourhood is matched by name or alias; an unknown one is kept as the place's area text.
- The history (`audit_log`) shows them as `system` / `drafts-api`. They have no creator, so collaborators don't see them as their own.

## Sending

`node scripts/send-drafts.mjs data/<file>.json` from `web/` (`web/data/` is ignored by git). It reads the key from `~/.config/wtggrlg/drafts-key` and only sends to wtggrlg.com or localhost.

```json
{ "places": [{ "name": "", "city": "pasig", "neighbourhood": "Buting", "category": "food", "location": "Google Maps link", "description": "", "tip": "", "tags": ["date-night"] }] }
```

## Turning it off, or changing the key

Empty or replace `DRAFTS_KEY` in the server's `.env` and recreate the web container. If the key leaks, the worst it allows is junk drafts, which visitors never see.

## Files

`web/src/app/api/drafts/route.ts` (+ test), `web/src/lib/drafts/`, `web/scripts/send-drafts.mjs`
