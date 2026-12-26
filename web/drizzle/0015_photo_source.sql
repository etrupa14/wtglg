-- Photo source (2026-12-26): where a photo came from. Staff pick it at upload ("Where's this from?"); the SEO photo
-- rule (src/lib/seo/photo-rights.ts) is built around it. Null = a community upload, or an older photo whose origin
-- isn't clear (those keep the old rule).
CREATE TYPE "public"."photo_source" AS ENUM('facebook', 'instagram', 'threads', 'website', 'own_photo', 'owner_sent');--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "source" "photo_source";--> statement-breakpoint
-- Backfill only where the existing data is unambiguous:
-- 1. credited "Facebook Page" (staff copied it from the business's page) -> facebook;
UPDATE "photos" SET "source" = 'facebook' WHERE "source" IS NULL AND lower(btrim("credit")) = 'facebook page';--> statement-breakpoint
-- 2. a staff upload with no credit and no source link (a photo our staff took) -> own_photo.
UPDATE "photos" SET "source" = 'own_photo'
WHERE "source" IS NULL
  AND "submitted_by_staff_id" IS NOT NULL
  AND btrim("credit") = ''
  AND ("source_url" IS NULL OR btrim("source_url") = '');
-- Everything else stays null.
