# Place identity — troubleshooting

| Symptom | Likely cause | Check / fix |
|---|---|---|
| Obvious duplicate not suggested | (a) pins >500 m apart and no `destinationId` passed; (b) name similarity <0.5 after filler removal; (c) >50 live places within 500 m and the unordered `LIMIT 50` dropped it; (d) the existing place is `merged` / `rejected` | Compare `normalizeName` of both names; check `select count(*) from places where ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint(lng, lat),4326)::geography, 500)`. Pass `destinationId`. |
| Two different places flagged as duplicates | Same normalised name within 150 m (floored at 0.85), e.g. "Lola's Bar" vs "Lola's Resto" both normalise to `lolas` | Expected: a human decides. If a filler word erased the distinguishing part, reconsider `FILLER_WORDS`. |
| `DuplicateIdentifierError` on create for a legit second place | Shared phone or website (booking line, group site) | Leave that field off or confirm it is really a different place. |
| Identifier silently not stored | Value did not parse (invalid phone, Instagram post URL, social link in Website field) | Run the normaliser in a test: `normalizePhone("…")` returns `null` for invalid numbers. |
| Slug got `-2` though no visible place has that name | A pending/hidden/rejected/merged place or a redirect to another place holds it | `select id, status from places where destination_id = … and slug = …`; `select * from slug_redirects where old_slug = …`. |
| Old URL 404s after rename/merge | Redirects are written but not served (known gap) | The row is in `slug_redirects`; build the redirect route. |
| `Could not find a free slug for "…"` | 1000 places with the same base slug in one destination | Practically only from a script loop; check for a runaway import. |
| Raw unique-violation on `places_destination_slug_key` or `place_identifiers_kind_value_key` | Concurrent writes | Retry; consider catching and mapping to `PlaceError`. |

Tests:

```bash
cd web && npx vitest run src/lib/identity            # pure, no DB
cd web && npx vitest run src/lib/places              # needs local Postgres
```
