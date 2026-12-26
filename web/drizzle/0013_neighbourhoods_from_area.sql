-- Free-text `places.area` values become neighbourhoods (decision 2026-12-26). One neighbourhood per distinct area per
-- city (case and accents ignored; the first spelling wins), the place points at it and its `area` is cleared (the column
-- stays as a legacy fallback for suggestions and imports that match no neighbourhood). Safe on a fresh database (no rows)
-- and re-runnable: an area that is already a neighbourhood is linked, not duplicated.
-- Slugs share the /<city>/<x> namespace with places and topics, so a clash gets "-area" appended. The topic slugs below
-- mirror src/lib/topics.ts on 2026-12-26; later topics are reserved by the app (src/lib/slugs.ts).

-- 1. The neighbourhoods.
INSERT INTO "neighbourhoods" ("destination_id", "name", "slug")
SELECT DISTINCT ON (a."destination_id", a."slug")
	a."destination_id",
	a."name",
	CASE
		WHEN a."slug" IN ('coffee', 'cafes', 'date-ideas', 'food-trip', 'street-food', 'open-late', 'basketball-courts', 'badminton-courts',
			'gyms', 'courts-and-gyms', 'thrift-shops', 'streetwear', 'clothing-shops', 'gigs', 'where-to-go')
			OR EXISTS (SELECT 1 FROM "places" p WHERE p."destination_id" = a."destination_id" AND p."slug" = a."slug")
		THEN a."slug" || '-area'
		ELSE a."slug"
	END
FROM (
	SELECT p."destination_id", btrim(p."area") AS "name",
		btrim(regexp_replace(lower(unaccent(btrim(p."area"))), '[^a-z0-9]+', '-', 'g'), '-') AS "slug", p."created_at"
	FROM "places" p
	WHERE btrim(p."area") <> '' AND p."neighbourhood_id" IS NULL
) a
WHERE a."slug" <> ''
ORDER BY a."destination_id", a."slug", a."created_at"
ON CONFLICT ("destination_id", "slug") DO NOTHING;
--> statement-breakpoint

-- 2. Places point at their neighbourhood (by name, case and accents ignored), and the free text is cleared.
UPDATE "places" p SET "neighbourhood_id" = n."id", "area" = '', "updated_at" = now()
FROM "neighbourhoods" n
WHERE p."neighbourhood_id" IS NULL AND btrim(p."area") <> '' AND n."destination_id" = p."destination_id"
	AND lower(unaccent(n."name")) = lower(unaccent(btrim(p."area")));
