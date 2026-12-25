ALTER TABLE "places" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "verified_by" text;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_verified_by_staff_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."staff_users"("id") ON DELETE set null ON UPDATE no action;