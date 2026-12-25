# Cities (destinations) — reference list

The destinations every environment gets from `npm run db:seed` (`web/scripts/reference-data.ts`).

## Decision (2026-12-26)

The owner: "the important part is the city; it should be seeded on our end; Luzon and Visayas for now; only the most population-dense first."

- **Cities only** (highly urbanized, independent component and component cities), not municipalities, islands or areas.
- **Luzon (including Metro Manila) and Visayas only.** Mindanao is out for now, which also drops the earlier island and resort destinations (Siargao, El Nido, Coron, Boracay, Bohol, La Union, Dumaguete).
- **The 25 densest**, ordered by density: `sort_order` = density rank (1 = densest). All 25 active on first insert.
- Kind `city`. Taglines are plain and factual (the metro area or province, "Capital of the Philippines" for Manila). There are no marketing claims.

## Method

- **Population:** PSA 2020 Census of Population and Housing (CPH), as published per city on PhilAtlas, cross-checked against Wikipedia's city list and Wikidata.
- **Land area:** the PSA land area as published per city on PhilAtlas. Where Wikipedia's list (old NSCB figures) differs, PhilAtlas is used (see conflicts).
- **Density** = population / land area (km²), rounded to whole people per km².
- **Centre:** PhilAtlas "city center" coordinates (the poblacion / city hall area), 4 decimals.
- Candidates: every city in the Wikipedia "Cities of the Philippines" table in regions NCR, I–V, CAR, VI, VII, VIII and NIR, ranked by density. The top ~35 were checked against PhilAtlas.

## The list

| # | City | Slug | Province | Island group | Population (2020) | Land area (km²) | Density (/km²) |
|---|---|---|---|---|---:|---:|---:|
| 1 | Manila | `manila` | Metro Manila | Luzon | 1,846,513 | 24.98 | 73,920 |
| 2 | Mandaluyong | `mandaluyong` | Metro Manila | Luzon | 425,758 | 9.29 | 45,830 |
| 3 | Pasay | `pasay` | Metro Manila | Luzon | 440,656 | 13.97 | 31,543 |
| 4 | Caloocan | `caloocan` | Metro Manila | Luzon | 1,661,584 | 55.80 | 29,777 |
| 5 | Makati | `makati` | Metro Manila | Luzon | 629,616 | 21.57 | 29,189 |
| 6 | Navotas | `navotas` | Metro Manila | Luzon | 247,543 | 8.94 | 27,689 |
| 7 | Malabon | `malabon` | Metro Manila | Luzon | 380,522 | 15.71 | 24,222 |
| 8 | San Juan | `san-juan` | Metro Manila | Luzon | 126,347 | 5.95 | 21,235 |
| 9 | Marikina | `marikina` | Metro Manila | Luzon | 456,059 | 21.52 | 21,192 |
| 10 | Taguig | `taguig` | Metro Manila | Luzon | 886,722 | 45.21 | 19,613 |
| 11 | Las Piñas | `las-pinas` | Metro Manila | Luzon | 606,293 | 32.69 | 18,547 |
| 12 | Quezon City | `quezon-city` | Metro Manila | Luzon | 2,960,048 | 171.71 | 17,239 |
| 13 | Pasig | `pasig` | Metro Manila | Luzon | 803,159 | 48.46 | 16,574 |
| 14 | Valenzuela | `valenzuela` | Metro Manila | Luzon | 714,978 | 47.02 | 15,206 |
| 15 | Parañaque | `paranaque` | Metro Manila | Luzon | 689,992 | 46.57 | 14,816 |
| 16 | Mandaue | `mandaue` | Cebu | Visayas | 364,116 | 25.18 | 14,461 |
| 17 | Bacoor | `bacoor` | Cavite | Luzon | 664,625 | 46.17 | 14,395 |
| 18 | Muntinlupa | `muntinlupa` | Metro Manila | Luzon | 543,445 | 39.75 | 13,672 |
| 19 | San Pedro | `san-pedro` | Laguna | Luzon | 326,001 | 24.05 | 13,555 |
| 20 | Biñan | `binan` | Laguna | Luzon | 407,437 | 40.27 | 10,118 |
| 21 | Cavite City | `cavite-city` | Cavite | Luzon | 100,674 | 10.89 | 9,245 |
| 22 | Lapu-Lapu | `lapu-lapu` | Cebu | Visayas | 497,604 | 58.10 | 8,565 |
| 23 | Cabuyao | `cabuyao` | Laguna | Luzon | 355,330 | 43.30 | 8,206 |
| 24 | Dasmariñas | `dasmarinas` | Cavite | Luzon | 703,141 | 90.13 | 7,801 |
| 25 | Santa Rosa | `santa-rosa` | Laguna | Luzon | 414,812 | 54.84 | 7,564 |

23 Luzon, 2 Visayas. Mandaue and Lapu-Lapu are highly urbanized cities, so they are independent of Cebu province, but PSA groups them with it. Centre coordinates are in `reference-data.ts`.

Next in line (not seeded): Angeles (Pampanga, 462,928 / 63.37 = 7,305), Meycauayan (7,030), Talisay, Cebu (6,598), Baguio (6,370), San Jose del Monte (6,177), Iloilo City (5,842).

## Conflicts and choices

| City | Conflict | Used |
|---|---|---|
| Manila | Land area 24.98 km² (PSA via PhilAtlas, Wikidata) vs 42.34 km² (Wikipedia list, which includes reclaimed land) | 24.98. Rank 1 either way |
| Mandaluyong | 9.29 (PhilAtlas, Wikidata) vs 11.26 (Wikipedia list) | 9.29. Rank 2 either way |
| Makati | 2020 census 629,616 (PSA, PhilAtlas) vs 292,743 on the Wikipedia list, which removes the 10 "EMBO" barangays transferred to Taguig after the 2023 Supreme Court ruling | 629,616 (the census as published) |
| Taguig | 886,722 / 45.21 (PSA, PhilAtlas) vs 1,223,595 / 47.28 (Wikipedia list including EMBO; Wikidata area 47.28) | 886,722 / 45.21. With 47.28 the density would be 18,755, which changes no rank |
| Marikina | 456,059 (PhilAtlas, Wikidata) vs 456,159 (Wikipedia list) | 456,059 |
| Mandaue | Land area 25.18 (PhilAtlas, Wikipedia list) vs 34.87 (Wikidata) | 25.18. With 34.87 the density would be 10,442, still in the top 25 |
| Biñan, Cabuyao | 40.27 / 43.30 (PhilAtlas) vs 43.50 / 43.40 (Wikipedia list) | PhilAtlas. In the top 25 either way |
| **Imus** (Cavite) | Land area 53.15 (Wikipedia list), 64.70 (Wikipedia article) and 171.66 (PhilAtlas). That puts its density between 2,894 and 9,347, so whether it makes the top 25 depends on which figure is right | **Dropped as unverifiable**, and the next city was taken |
| Angeles | 60.27 (Wikipedia list), 66.27 (Wikipedia density template) and 63.37 (PhilAtlas) | PhilAtlas: 7,305, rank 26, just below Santa Rosa. With 60.27 it would be 7,681 and take rank 25 instead of Santa Rosa |
| Muntinlupa | The Wikipedia list's coordinate (15.71 N) is wrong | PhilAtlas centre 14.3949, 121.0444 |

## Seeding behaviour

- `npm run db:seed` is insert-missing by slug (`on conflict do nothing`). It never updates or deletes rows. Admin edits survive, and **destinations dropped from the list (siargao, el-nido, coron, boracay, bohol, la-union, dumaguete, cebu-city, baguio, taguig-bgc) stay** in any database that already has them. An admin can hide them (`is_active = false`).
- To pick up a corrected figure or tagline in an existing database, edit it in the admin. The seed will not overwrite it.
- Sample places for tests and CI (`npm run db:seed:sample`) use some destinations that are not reference cities. The sample seed inserts those itself (`sampleDestinations` in `web/src/lib/data/sample.ts`, tagline "Sample destination (test data)"), so they only exist in the e2e/CI database.

## Sources

- PSA, 2020 Census of Population and Housing (2020 CPH). The population figures come from it, as cited by PhilAtlas and Wikipedia. psa.gov.ph refuses automated requests, so it was not fetched directly.
- PhilAtlas (PSA 2020 census population, land area, city centre), one page per city, e.g. <https://www.philatlas.com/luzon/ncr/manila.html>, <https://www.philatlas.com/luzon/ncr/makati.html>, <https://www.philatlas.com/luzon/ncr/taguig.html>, <https://www.philatlas.com/visayas/r07/mandaue.html>, <https://www.philatlas.com/visayas/r07/lapu-lapu.html>, <https://www.philatlas.com/luzon/r04a/cavite/imus.html>, <https://www.philatlas.com/luzon/r03/angeles.html>. Some pages were read from the Wayback Machine because the site blocks automated requests.
- Wikipedia, "Cities of the Philippines § List of cities" (population cites PSA 2020; area cites PSA/NSCB): <https://en.wikipedia.org/wiki/Cities_of_the_Philippines#List_of_cities>
- Wikidata (2020 population and area properties), used as a third cross-check: <https://query.wikidata.org/>
