ALTER TABLE "photos" ADD COLUMN "confirmed_at" timestamp with time zone;
--> statement-breakpoint
-- Rows that exist before this column were already confirmed (or imported): treat them as confirmed so they keep showing in Review.
UPDATE "photos" SET "confirmed_at" = COALESCE("processed_at", "created_at");
