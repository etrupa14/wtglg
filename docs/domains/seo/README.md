# SEO

> Search pages for real searches, such as "coffee shops in Pasig", "date ideas in Pasig" or "where to go in Buting". They are built only from approved, non-chain places and read like a short zine article: text only, no photos. A background job keeps a 0–100 score per place, keeps each page's place list and indexability, refreshes caches and the sitemap, and pings IndexNow.

## Routes and the 3-place rule

| URL | What |
|---|---|
| `/<city>/<topic>` | Topic in a city ("Coffee shops in Pasig"). `/<city>/where-to-go` redirects to `/<city>` |
| `/<city>/<neighbourhood>` | "Where to go in Buting, Pasig" |
| `/<city>/<neighbourhood>/<topic>` | "Coffee in Buting, Pasig". `/…/where-to-go` redirects to the neighbourhood page |
| `/<city>/<place>` | Place page (unchanged URL) |

- The second segment resolves in this order: topic, place, neighbourhood, slug redirect, 404 (`web/src/app/[city]/_views/resolve.ts`).
- Slugs never collide (see [neighbourhoods](../neighbourhoods/README.md)).
- **Indexable from 3 places with a "why we like it" line** (`MIN_INDEXABLE_PLACES`; the line is the tip, else the first sentence of the description, `web/src/lib/seo/note.ts`). Places without either still belong to the page but don't count.
- Fewer than 3 such places: the page renders with `noindex, follow` and is left out of the sitemap.
- With no qualifying places at all it is a 404.

## Story layout (2026-12-26, `web/src/app/[city]/_views/LandingView.tsx`, `web/src/lib/seo/story.ts`)

- Breadcrumb → eyebrow with the topic icon → H1 ("Date ideas in Pasig") → the generated intro.
- A numbered list (`ol.story-list`): big number, the place name as an H2 linked to the place page, its neighbourhood, the "why we like it" line, a facts row (price tag, up to 3 tag chips with icons — the topic's own tags first — and hours when set), and "See the place →".
- **No photo boxes at all**: no images, no placeholders (`buildStory` strips photos from the places).
- **Places without a line**: one small "Also around here: A, B" line under the list (chosen over omitting them: they stay reachable, and a page whose places have no notes yet isn't blank). They are never numbered, never in the ItemList, never counted.
- **Neighbourhood pages: "Also near Buting"** (`lib/seo/nearby.ts`): up to 4 places of the same kind within 2 km of the middle of the neighbourhood's places, across city borders, with a rough walk or drive time. They never count toward the 3-place rule.
- Coffee pages: title "Coffee shops in Buting, Pasig", H1 "Where to have coffee in Buting, Pasig" (the two ways people search).
- Then "More in Pasig" / "More around Buting".
- Zine look (`web/src/styles/zine.css`, `.story-*`): paper ground, thick numbers, a 3px ink rule under the header and 2px ink rules between entries, no stickers.
- Structured data: ItemList of the numbered places (position, name, url, **no image**) + BreadcrumbList. Share card: always the brand card.
- **Intro wording** (`topicIntro`): the topic's lede, then sentences naming the places, their neighbourhoods, shared tags and one plain fact (shared price, else how many list hours). Each sentence has several wordings; the place picks a starting one and the topic's position moves each topic to a different one, so two pages in one city (coffee and cafés listing the same places) don't share sentences. Stable, data-built, no AI. Each topic has a `noun` ("court"/"courts").

## Topic registry (`web/src/lib/topics.ts`)

Every rule excludes places tagged `chain`. Each topic has a title, heading and lede. The intro adds real place names, neighbourhoods and shared tags (`topicIntro`).

| Topic | Rule |
|---|---|
| coffee | food + specialty-coffee / pour-over / espresso-bar / roasts-in-house / single-origin / local-beans / matcha-tea. `cafes` was folded in (2026-12-27: same places, competing pages); `/…/cafes` redirects here (308, `TOPIC_REDIRECTS` in `next.config.ts`) |
| date-ideas | tag date-night (any category) |
| food-trip | food |
| street-food | food + street-food |
| open-late | tag open-late |
| courts-and-gyms | sports |
| basketball-courts | sports + basketball |
| badminton-courts | sports + badminton |
| volleyball-courts, tennis-courts, futsal-courts, boxing-gyms, climbing-gyms, swimming-pools, running-spots | sports + volleyball / tennis / futsal-football / boxing-muay-thai / climbing / swimming / running-track |
| gyms | sports + weights-gym-floor / functional-training / boxing-muay-thai / climbing |
| clothing-shops | clothing |
| thrift-shops | clothing + thrift-ukay-ukay |
| streetwear | clothing + streetwear |
| gigs | events |
| where-to-go | everything (non-chain) |

**Detail topics** (`detail: true`, after the main ones; owner decision 2026-12-27: every kind of place, not just coffee): work-and-study, barkada, with-kids, pet-friendly, solo, quiet-places, cozy-places, lively-places, photo-spots, hole-in-the-wall, local-favourites, wheelchair-access, budget-eats, fancy-dinners, bakeries, filipino-food, home-cooking, healthy-food, halal-food, eat-all-you-can, bars, rooftops, videoke, live-music, open-mic, vintage-shops, sneaker-shops, local-brands, tailors, workwear, plus-sizes.
- Every tag either has a page or is in `FACT_TAGS` (parking, aircon, showers…: shown on the place, no page). A test fails when a new reference tag is in neither. Tags an admin adds in Settings have no page until added to `topics.ts`.
- **No copies**: a detail page listing exactly the places another page in the same city or neighbourhood lists is `noindex` and out of the sitemap (`indexableTopics`, shared by the job and the page).
- City and landing pages link to at most ~10 topics: the main ones, then the fullest details (`topicLinks`). The rest are reached from the tag chips.

**What a place is called** (`kindTopic`, `placeKind` in `lib/where.ts`): the first topic with a `kind` its tags fit ("Coffee shop", "Basketball court"), else its category ("Food"). A sports place with several sports is named after the one its description mentions first (Double Play has basketball too, but it is a badminton court to the people who go). Used on cards, "What's next?", Near me, the place page and its title.
**Tag chips are links** on the place page when a topic page uses that tag (`tagTopics`: Espresso bar → coffee, Date night → date-ideas). The city page lists its topics at the top ("What are you after?") and its neighbourhoods at the bottom.

Home intents map to topics: Eat → food-trip, Coffee → coffee, Date → date-ideas, Catch a gig → gigs, Play → courts-and-gyms, Shop → clothing-shops.

## The job (`web/src/lib/seo/job.ts`, queue `seo.refresh`)

**When it's queued:**
- after a place is created, edited, approved, hidden, unhidden or merged;
- after photo status, cover, details (including the photo source) or order changes;
- when a business answers ("Owner verified", photo permissions);
- when a business takes its live page down from an "Already published" link (the place is hidden, see business-consent);
- when a suggestion is approved;
- when a neighbourhood changes;
- from the admin SEO page ("Refresh all now");
- nightly at 04:41 UTC (`{all:true}`).

Jobs for the same place are de-duplicated with a `singletonKey` and start 3 seconds after they are queued.

**What it does:**
1. **Scores.** It scores each place in scope and stores the score, breakdown and tips in `seo_place_scores`. An input hash makes an unchanged place a no-op. Places in the city that were never scored are backfilled.
2. **Pages.** It recomputes each affected city's pages (`computeCityPages`) under a per-city advisory lock. It upserts `seo_pages`, replaces `seo_page_places`, and empties pages that lost every place.
3. **Notify (outbox).** Changed pages and published place URLs are flagged `notify_pending` in the same transaction. After the commit the job:
   - revalidates the tags `seo` and `destination:<city>` and the paths plus `/sitemap.xml`. It does this through `POST /api/internal/revalidate`, signed with an HMAC of `BETTER_AUTH_SECRET`, because `revalidateTag` can't run outside a request;
   - pings IndexNow when `INDEXNOW_KEY` is set (the key is served at `/indexnow-key.txt`);
   - clears the flags and deletes emptied pages.

**Retries:** the job is idempotent. A failed notification throws and the flags stay, so the retry sends them (tested).

## Score factors (100, rebalanced 2026-12-26, `SCORE_VERSION` 2)

| Factor | Points |
|---|---|
| Why we like it (tip) | 15 |
| Description | 15 if ≥160 chars and 2+ real sentences, 11 if ≥160, 6 if ≥60 |
| Permitted cover photo | 10 |
| Cover caption (alt) | 3 |
| ≥3 permitted photos | 4 |
| Address | 8 |
| Pin | 5 |
| Hours | 8 |
| Neighbourhood | 8 |
| Category | 3 |
| Tags | 8 if ≥3, 4 if 1–2 |
| Owner verified | 7 |
| Author verified | 6 |

- Tips are ordered by priority, then by points gained: "Add a 'why we like it' note — this is what ranks" first, then the description. The admin SEO page marks the first tip "Do this first".
- Photo factors count only photos the rule below allows.
- `SCORE_VERSION` is part of the job's input hash: bumping it rescores every place once.

## Photo rights (`web/src/lib/seo/photo-rights.ts`)

SEO uses (place JSON-LD `image`, the place share card, the score's photo factors) take a photo only when the rule allows it. Built around `photos.source` (see [photos](../photos/README.md#photo-source)):

| Source | Allowed for SEO |
|---|---|
| `own_photo`, `owner_sent` | Yes |
| `facebook`, `instagram`, `threads`, `website` | Only with a `business_consent` grant (the owner OK'd it on its preview link; the upgrade is automatic) |
| null (community / older) | Old rule: a grant (`business_consent`, `own_photo`, `licensed`), or a staff upload with no credit and no source link |

| Surface | Photos shown |
|---|---|
| Landing pages (`/<city>/<topic>`, neighbourhood pages) | **None** (text-first) |
| Place page JSON-LD `image` | Permitted only (`placeJsonLd`) |
| Place OG image | Permitted cover, else the brand card; landing pages always the brand card |
| City page `/<city>` cards, "What's next", `/near` | All approved photos |
| Place page photo strip | All approved photos, "Photo: <credit> ↗" linked to the post when set |

## Metadata

- Titles: "Yohannes Cafe, coffee shop in Buting, Pasig — wtggrlg" and "Coffee shops in Pasig — wtggrlg". `metadataBase` comes from `APP_URL`.
- Canonicals are set on place, landing and city pages.
- OG image: `[city]/[place]/opengraph-image.tsx` uses a permitted cover, else the brand card.
- JSON-LD: LocalBusiness subtypes (CafeOrCoffeeShop, Restaurant, ExerciseGym, SportsActivityLocation, ClothingStore, BarOrPub, MusicVenue), BreadcrumbList and ItemList (landing pages; name + url, no image).
- `app/sitemap.ts` has lastmod. It is rendered on request (`connection()`), never at build: the Docker image is built without the database, so a prerendered sitemap listed only the home page after each deploy.
- **Who we are**: `/about` ("What is wtggrlg?") and the home page carry WebSite + Organization data (`siteJsonLd`: name, what it is short for, logo, contact email). Add `sameAs` once social pages exist. The home page is canonical at `/`, whatever follows the `?`. `about` is a reserved city slug.
- `app/robots.ts` disallows `/admin`, `/plans`, `/p/`, `/preview` and `/api/`.

## Admin

- `/admin/seo` lists:
  - every page with Live/Waiting status, its place count and how many of those have a note ("Waiting · needs N more with a note");
  - place scores, lowest first, with the top tips.
- A score chip appears in the places list and the editor header.

## Files

- `web/src/lib/seo/*`, `web/src/lib/topics.ts`, `web/src/lib/jobs/index.ts`
- `web/src/app/{sitemap,robots}.ts`, `web/src/app/api/internal/revalidate/route.ts`, `web/src/app/indexnow-key.txt/route.ts`
- `web/src/app/[city]/_views/*`, `web/src/app/[city]/[place]/**`, `web/src/app/admin/(console)/seo/**`
- Tests: `web/src/lib/seo/{job,seo-pure}.test.ts`, `web/src/lib/topics.test.ts`, `web/src/app/sitemap-robots.test.ts`, `web/src/app/[city]/_views/LandingView.test.ts` (rendered page: no images, only noted places, JSON-LD), e2e "topic pages read like a short story"

## Configuration

- `INDEXNOW_KEY`: optional, 8–128 letters, digits or dashes.
- `APP_URL`: absolute URLs.
- `SEO_JOBS_DISABLED=1`: no queueing and no worker (set by `vitest.setup.ts`).

## Known gaps

- The job revalidates `seo` and city tags, not the global `places` tag. Place changes made through the services already expire it.
- Re-running the job by hand: there is no npm script yet. Use the admin button.
