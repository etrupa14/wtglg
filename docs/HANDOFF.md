# wtggrlg handoff (2026-12-26)

Where the work stands, so a new session or account can pick it up. Read this, `CLAUDE.md` and `docs/domains/README.md` first.

## What wtggrlg is

"Where to go, get ready, let's go": a neighbourhood places PWA. **A brochure, not a directory.** Only places the owner genuinely likes, the good ones "that feel like nobody's watching". No popularity ranking. Places tagged chain are left out of discovery, What's next and SEO. Every place has a "why we like it" line. **Places first, plans second.** Voice: `.claude/skills/wtggrlg-voice/SKILL.md` (warm, neighbourhood-level, never "the Philippines", never corporate).

- Repo: github.com/etrupa14/wtglg (public). Branch `mvp-foundation`, PRs go to `main`.
- App in `web/`: Next.js 16.5 App Router (cacheComponents), React 19, Tailwind v4 tokens, Drizzle + Postgres/PostGIS, better-auth magic link, pg-boss, sharp, S3. Local services run through docker compose (S3Mock, Mailpit on :8025).
- Dev server: `cd web && npm run dev -- -H 0.0.0.0 -p 3000`.
- Internal names keep "wtglg" (DB, docker images, `/opt/wtglg`, localStorage `wtglg.v2`). AWS resources are `wtggrlg-*`.
- The only real place in the DB is **Yohannes Cafe** (Pasig, neighbourhood Buting, Food, Author verified, 10 photos with source `facebook`).

## Rules (don't break these)

- **Never commit or push unless the user asks for that action in that turn.**
- **Never publish secrets.**
  - Only `*.example` env files with placeholders are committed.
  - Never read `web/.env`, which holds the Facebook App Secret (reset it before production).
  - Never read `~/.aws` credentials.
  - `infra/terraform.tfvars` has a personal email. It is gitignored; never commit it.
- **AWS:** always `--profile wtggrlg` (personal account, Tokyo ap-northeast-1 only). Never use the company account. Terraform apply and anything else that costs money needs an explicit yes each time.
- Server `.env` secrets are typed by the user in the Lightsail browser terminal, never pasted in chat.
- Commit messages end with the Co-Authored-By line, and PR bodies with the Claude Code line.
- This is a **thesis / personal** project. Don't create artifacts on a work account. Screenshots for the user go to `~/Desktop/wtggrlg-thesis-screenshots/`.

## Built this session (on `mvp-foundation`)

- **Brand:** flat rubber-hose sneaker logo (wtg looking, gr lacing, lg running), wordmark, icons, OG image. Files in `src/components/brand/`, `public/brand/` and `src/styles/brand.css`.
- **Four categories** (migration 0010): Food, Sports (Courts & gyms), Clothing, Gigs & events.
- **Tag icons and Owner verified** (0011). The badge appears when an owner or manager approves through the invite.
- **Neighbourhoods** (0012/0013) as collective names, not addresses, e.g. Buting in Pasig. Slugs replace IDs in URLs, including admin `/admin/places/[city]/[place]`.
- **SEO:**
  - topic pages (coffee, date-ideas, gigs and the rest) per city and neighbourhood;
  - sitemap, robots, JSON-LD;
  - pg-boss `seo.refresh` job plus a nightly run, score cache, IndexNow (only if `INDEXNOW_KEY` is set).
- **Street-zine look:** paper `#f6f4ee`, sticker outlines with shadows, zine section heads. Home asks the intent first ("What are you after?"), then "Around where?". City page has "More in X" at the bottom.
- **Business invites, two kinds** (0014):
  - **Ask first** (for a place that isn't live yet);
  - **Already published** (for a live place). Its "Take it down" hides the place instantly, clears Owner verified, refreshes SEO and creates a Review item.
  - Messages are English only.
- **Photo source** (0015): Facebook / Instagram / Threads / Website / We took it / Owner sent it.
  - Set per batch, with a per-photo override.
  - Credit fills in automatically, with an optional post link.
  - Social and website sources require the staff checklist and an "I checked this" tick.
  - Social photos never go on SEO surfaces unless the owner approves them (`business_consent`).
- **Text-first SEO pages:**
  - numbered story layout with no photos;
  - only places with a "why we like it" note count toward the 3-place indexable rule;
  - score reweighted so the note is worth the most.
- **Loading:**
  - the lacing-up loader is now centered;
  - **new mandatory page transition**: a full-screen "Lacing up…" for at least **800 ms** on every move to another page. It lives in `src/components/PageTransition.tsx`, is mounted in `src/app/layout.tsx`, and `startPageTransition(href)` is called before `router.push`.
  - It skips filter and query-only changes, hash links, new tabs, other sites and `/admin`. It gives up after 8 s.

**Last checks:**
- 574/574 unit tests pass, plus lint (0 errors) and typecheck.
- Playwright: 15/16 passed on the full run. The one failure was the home-screen test on desktop, which passed on a rerun and doesn't touch the transition.
- `npm run build` passes (re-run before the commit, with 580/580 unit tests).

**Bot and cost protection:** a per-address request cap in `src/proxy.ts`, spoof-proof visitor addresses and Cloudflare-ready
Caddy, AI training crawlers refused in `robots.txt`. What's still open is in `docs/deployment.md`, "Bots and cost".

## Decisions made

- Stale info will be handled by **reviews** later. No closed flag, "last checked" date or byline for now.
- **Photo rights:** the place page, city page, results and What's next show approved photos with credit. Google pages and link previews show none, or only permitted ones. Staff download from the business's socials; skip watermarks, photographer credits, stock images and close-up faces. Honour removal requests within a day. Get a Philippine IP lawyer check before ads.

## Next steps

1. Run `npm run build` once more, then commit and open a PR, when the user asks.
2. Go live:
   1. `terraform apply` the 3 planned resources (CloudFront, IAM policy, S3 bucket policy) after the user says yes;
   2. the user creates an IAM access key for `wtggrlg-server`;
   3. the user types the server `.env` in Lightsail (`APP_URL=https://wtggrlg.com`, `S3_BUCKET=wtggrlg-photos-<account-id>`, `CLOUDFRONT_DISTRIBUTION_ID`, `PHOTO_PUBLIC_BASE_URL`, `MAIL_FROM`, `INDEXNOW_KEY` and secrets);
   4. the user approves the GitHub `production` deploy;
   5. seed;
   6. load places (`db:places:save` / `db:places:load`);
   7. watch `seo.refresh`.
3. Things the user still has to do: SES production access, and make the GHCR packages public.

**Open questions:**
- The "wtggrlg" design-system artifact is still on the work Claude account: save it locally and delete it there?
- Rename the "My plans" header to "My places"?
- Add redirects for renamed neighbourhoods?
- Send Yohannes Cafe the "Already published" invite.
- Some older tests leave audit rows behind. Low priority.

Infra notes: Lightsail `wtggrlg-web`, static IP (Terraform output `static_ip`), buckets `wtggrlg-photos-<account-id>` / `wtggrlg-backups-<account-id>`, SES and Cloudflare DNS set up for wtggrlg.com. See `docs/deployment.md` and `infra/README.md`.
