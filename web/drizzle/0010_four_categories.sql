-- Four launch categories (decision 2026-12-26): food, sports (courts & gyms), clothing, events (gig spots).
-- Retired: cafe, bar, beach, viewpoint, nature, tour, sights, stay, shopping. Their places move to food, scoped tag groups
-- follow, the Outdoors and Stay type groups go (with their tags and the places' picks), Coffee & craft and Kitchen apply
-- to food, Drinks to food and events. Safe on a fresh database (most statements then touch no rows) and re-runnable.
-- The new tag groups (Sport, Court & gym, Style, Shop, Sound, Venue) are inserted by `npm run db:seed`.

-- 1. The four categories, with their icons and order (names and order are reset to the launch values).
INSERT INTO "categories" ("slug", "name", "plural", "icon", "sort_order")
VALUES
	('food', 'Food', 'Food', 'utensils', 0),
	('sports', 'Sports', 'Courts & gyms', 'dumbbell', 1),
	('clothing', 'Clothing', 'Clothing shops', 'shirt', 2),
	('events', 'Gigs & events', 'Gig spots', 'mic-vocal', 3)
ON CONFLICT ("slug") DO UPDATE SET
	"name" = EXCLUDED."name",
	"plural" = EXCLUDED."plural",
	"icon" = EXCLUDED."icon",
	"sort_order" = EXCLUDED."sort_order",
	"updated_at" = now();
--> statement-breakpoint

-- 2. Places in a retired category move to food (on 2026-12-26 that is only Yohannes Cafe).
UPDATE "places" SET "category_id" = (SELECT "id" FROM "categories" WHERE "slug" = 'food'), "updated_at" = now()
WHERE "category_id" IN (SELECT "id" FROM "categories" WHERE "slug" IN ('cafe', 'bar', 'beach', 'viewpoint', 'nature', 'tour', 'sights', 'stay', 'shopping'));
--> statement-breakpoint

-- Pending suggestions that name a retired category point at food too (approving them would otherwise fail).
UPDATE "submissions" SET "payload" = jsonb_set("payload", '{categoryId}', to_jsonb((SELECT "id"::text FROM "categories" WHERE "slug" = 'food')))
WHERE "payload"->>'categoryId' IN (SELECT "id"::text FROM "categories" WHERE "slug" IN ('cafe', 'bar', 'beach', 'viewpoint', 'nature', 'tour', 'sights', 'stay', 'shopping'));
--> statement-breakpoint
UPDATE "submissions" SET "payload" = jsonb_set("payload", '{changes,categoryId}', to_jsonb((SELECT "id"::text FROM "categories" WHERE "slug" = 'food')))
WHERE "payload"->'changes'->>'categoryId' IN (SELECT "id"::text FROM "categories" WHERE "slug" IN ('cafe', 'bar', 'beach', 'viewpoint', 'nature', 'tour', 'sights', 'stay', 'shopping'));
--> statement-breakpoint

-- 3. Retire the Outdoors and Stay type groups: the places' picks first, then other tags' "also in" links, the tags, the groups.
DELETE FROM "place_tags" WHERE "tag_id" IN (
	SELECT t."id" FROM "tags" t JOIN "tag_groups" g ON g."id" = t."group_id" WHERE g."slug" IN ('outdoors', 'stay-type')
);
--> statement-breakpoint
UPDATE "tags" t SET "also_in_group_ids" = ARRAY(
	SELECT x FROM unnest(t."also_in_group_ids") AS x WHERE x NOT IN (SELECT "id" FROM "tag_groups" WHERE "slug" IN ('outdoors', 'stay-type'))
)
WHERE t."also_in_group_ids" && ARRAY(SELECT "id" FROM "tag_groups" WHERE "slug" IN ('outdoors', 'stay-type'));
--> statement-breakpoint
DELETE FROM "tags" WHERE "group_id" IN (SELECT "id" FROM "tag_groups" WHERE "slug" IN ('outdoors', 'stay-type'));
--> statement-breakpoint
DELETE FROM "tag_groups" WHERE "slug" IN ('outdoors', 'stay-type');
--> statement-breakpoint

-- 4. Any other group scoped to a retired category follows its places to food (de-duplicated). Groups for every
-- category (empty scope) are left alone, so no group silently widens.
UPDATE "tag_groups" g SET "category_ids" = ARRAY(
	SELECT DISTINCT CASE WHEN c."slug" IN ('cafe', 'bar', 'beach', 'viewpoint', 'nature', 'tour', 'sights', 'stay', 'shopping')
		THEN (SELECT "id" FROM "categories" WHERE "slug" = 'food') ELSE u."id" END
	FROM unnest(g."category_ids") AS u("id") LEFT JOIN "categories" c ON c."id" = u."id"
), "updated_at" = now()
WHERE g."category_ids" && ARRAY(SELECT "id" FROM "categories" WHERE "slug" IN ('cafe', 'bar', 'beach', 'viewpoint', 'nature', 'tour', 'sights', 'stay', 'shopping'));
--> statement-breakpoint

-- 5. The food and gig groups (exact scopes).
UPDATE "tag_groups" SET "category_ids" = ARRAY(SELECT "id" FROM "categories" WHERE "slug" = 'food'), "updated_at" = now()
WHERE "slug" IN ('coffee-craft', 'kitchen');
--> statement-breakpoint
UPDATE "tag_groups" SET "category_ids" = ARRAY(SELECT "id" FROM "categories" WHERE "slug" IN ('food', 'events') ORDER BY "sort_order"), "updated_at" = now()
WHERE "slug" = 'drinks';
--> statement-breakpoint

-- "Chain" lived in Coffee & craft and also showed in Kitchen; both are Food now, so it would show twice.
UPDATE "tags" SET "also_in_group_ids" = array_remove("also_in_group_ids", (SELECT "id" FROM "tag_groups" WHERE "slug" = 'kitchen')), "updated_at" = now()
WHERE "slug" = 'chain' AND (SELECT "id" FROM "tag_groups" WHERE "slug" = 'kitchen') = ANY("also_in_group_ids");
--> statement-breakpoint

-- 6. Delete the retired categories (no place points at them any more).
DELETE FROM "categories" WHERE "slug" IN ('cafe', 'bar', 'beach', 'viewpoint', 'nature', 'tour', 'sights', 'stay', 'shopping');
