ALTER TABLE "places" ADD COLUMN "owner_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "owner_verified_invite_id" uuid;--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_owner_verified_invite_id_business_invites_id_fk" FOREIGN KEY ("owner_verified_invite_id") REFERENCES "public"."business_invites"("id") ON DELETE set null ON UPDATE no action;