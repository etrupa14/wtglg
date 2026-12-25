# Place identity — business rules

| # | Rule | Enforced in | Why / source |
|---|---|---|---|
| BR-1 | Names compare on `normalizeName`: lowercase, accents stripped (ñ→n), `&`→`and`, apostrophes removed (`Lola's`→`lolas`), punctuation→space, filler words removed. If every word is filler the folded name is kept, so the key is never empty. | `web/src/lib/identity/normalize.ts` | "Bahay Kape", "Bahay Café", "The Bahay Coffee Shop" compare equal. Tests: `normalize.test.ts`. |
| BR-2 | `FILLER_WORDS` = the, and, cafe, restaurant, resto, bar, beach, resort, coffee, kape, kitchen, eatery, bistro, grill, shop, inc, co. Add a word only after a real missed duplicate; never add distinguishing words (e.g. "house", "garden"). | `FILLER_WORDS` | Reviewed list (code comment). |
| BR-3 | Addresses compare on `normalizeAddress`: folded, common abbreviations expanded, `philippines`/`ph` and 4-digit postcodes dropped. | `normalizeAddress` | PH addresses are free-form. |
| BR-4 | An exact `(kind, value_normalized)` identifier hit means "same place": score 1 in matching, and a write that would give an identifier to a second place is refused with `DuplicateIdentifierError`. | `scoreMatch`, `assertIdentifiersFree`, `UNIQUE(kind, value_normalized)` | Plan §2 identity, strongest signal first. |
| BR-5 | Identifier canonical forms: Facebook `facebook.com/<page>` (lowercase), `facebook.com/profile.php?id=N`, `facebook.com/pages/N`; Instagram / Threads bare lowercase handle; website = host without `www.`; phone = E.164, numbers without country code read as PH; Google place ID trimmed, `[A-Za-z0-9_-]{10,}`. Unparseable values are skipped, not errors. | `identifiers.ts` | Two spellings of one account must produce one value. Tests: `identifiers.test.ts`. |
| BR-6 | Social and aggregator hosts (facebook, instagram, threads, tiktok, x/twitter, youtube, linktr.ee, google/maps short links, tripadvisor, booking, agoda, airbnb, wa.me, …) never count as a `website_domain`. Facebook feature URLs (share, groups, photo, reel, …) and Instagram post/reel/story URLs yield no identifier; Threads post URLs still identify the author. | `NON_WEBSITE_DOMAINS`, `FACEBOOK_RESERVED`, `INSTAGRAM_RESERVED` | A link to a post is not the place's own account. |
| BR-7 | In free text, a bare `@handle` is read as Instagram; Threads needs its URL. Digits inside URLs are not read as phones; emails are not read as handles. | `extractIdentifiers` | Usual pattern in PH captions. |
| BR-8 | Fuzzy score: weights name 0.5 / distance 0.35 / address 0.15 (address weight only when both sides have one). Distance 1 ≤150 m, 0.3 at 500 m, 0 beyond. Same name (≥0.6) within 150 m floors at 0.85. >500 m with a different name caps at 0.3. Report ≥0.35; warn ≥0.75. | `match.ts` constants | Name is the best single signal; pins are noisy; addresses often missing. Tests: `match.test.ts`. |
| BR-9 | Merged and rejected places are never offered as matches. Candidate SQL is ordered (identifier hits, then name similarity, then distance) and returns at most 50 rows; results default to top 10 (the admin form shows 6). | `NON_MATCHABLE_STATUSES`, `findMatches`, `checkDuplicates` | They are gone; the cap must drop the least likely candidates. |
| BR-10 | Place slug = `slugify(name, destinationSlug)`: folded, hyphenated, trailing `-<destination>` dropped, ≤80 chars, `place` if empty. Unique **within the destination**; on collision `-2`, `-3` … up to `-1000`, then error. | `slugify`, `uniqueSlug`, `slugFor`, `UNIQUE(destination_id, slug)` | Destination is already in the URL. Plan §2 said `{name}-{city}` and a global unique; the code chose per-destination uniqueness and drops the redundant city. |
| BR-11 | A slug held by a redirect to **another** place is taken. A place may reuse its own old slug (rename back), which deletes that redirect. | `slugFor`, `updatePlace` | Old public links must not start pointing at a different place. |
| BR-12 | Renames of published places and every merge write `slug_redirects`. Unpublished renames don't (the URL was never public). | `updatePlace`, `mergePlaces` | Plan §2: "A slug is fixed once published". |
| BR-13 | Merge moves all identifiers to the survivor. Since identifiers are globally unique, they cannot collide. | `mergePlaces` | Merged duplicates keep resolving to the survivor. |

## Edge cases

- **Chains** (same name, different branches far apart) are not linked: capped at 0.3 (test "does not link places far apart that only share a name").
- **Neighbours with different names** in a busy street are kept apart even at a few metres (name weight dominates).
- **Same place, two pins ~480 m apart** scores as possible, not certain (test "edge of the range").
- **Wrong pin, right name**: caught only when the caller passes `destinationId` (name-only source).
- **Dense areas**: the candidate query is capped at 50 rows before scoring, ordered so identifier hits and the most similar names survive. A duplicate with a weak name match in a spot with more than 50 live places within 500 m (e.g. a mall) can still be cut.
- **Non-Latin names**: `fold` keeps all Unicode letters, so a name in a non-Latin script produces a non-ASCII slug (destination slugs are ASCII-only by schema; place slugs are not).
- **Suffix vs natural slug**: a place literally named "Cafe 2" slugs to `cafe-2`, which can also be a collision suffix. `uniqueSlug` checks every candidate, so no clash, just possibly surprising numbering.
- **Slug longer than 80** after suffix: the cap is applied before the suffix, so suffixed slugs can reach ~85 chars.
- **Concurrent creates** can pick the same slug or insert the same identifier; the unique index rejects the second with a raw Postgres error (the admin form shows "Someone saved a place with the same name or identifier a moment ago. Try again.").
- **Identifiers on update**: only phone/website-derived identifiers are kept in sync; Facebook/Instagram/Threads/Google identifiers can be added only on create (or via merge). The admin edit form shows identifiers read-only (known gap).
- **Phone shared by many places** (a resort's booking line, a tour agency) would block creating a second place. The only escape today is leaving the phone off.

## Open questions

- Should identifier kinds like `phone` be "strong" for every category? Tour operators and resorts commonly share numbers.
