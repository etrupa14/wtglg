ALTER TYPE "public"."staff_role" ADD VALUE 'collaborator';--> statement-breakpoint
ALTER TABLE "guests" ADD COLUMN "nickname" text;--> statement-breakpoint
ALTER TABLE "guests" ADD COLUMN "email" text;