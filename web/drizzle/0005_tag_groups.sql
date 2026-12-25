CREATE TABLE "tag_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"single" boolean DEFAULT false NOT NULL,
	"category_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tag_groups_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "group_id" uuid;--> statement-breakpoint
-- Data: every free-text group becomes a tag_groups row (slug from the label), and each tag points at it.
-- The new taxonomy itself (Good for, Practical, Price, ...) and the retirement of the old tags are done by `npm run db:seed`.
INSERT INTO "tag_groups" ("slug", "label", "sort_order")
SELECT trim(both '-' from regexp_replace(lower("group"), '[^a-z0-9]+', '-', 'g')), "group", min("sort_order")
FROM "tags" GROUP BY "group";--> statement-breakpoint
UPDATE "tags" SET "group_id" = g."id" FROM "tag_groups" g WHERE g."label" = "tags"."group";--> statement-breakpoint
ALTER TABLE "tags" ALTER COLUMN "group_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "also_in_group_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_group_id_tag_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."tag_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tags_group_idx" ON "tags" USING btree ("group_id");--> statement-breakpoint
ALTER TABLE "tags" DROP COLUMN "group";