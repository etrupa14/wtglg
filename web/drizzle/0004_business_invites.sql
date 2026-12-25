CREATE TYPE "public"."business_invite_photo_decision" AS ENUM('pending', 'approved', 'declined');--> statement-breakpoint
CREATE TYPE "public"."business_invite_status" AS ENUM('sent', 'opened', 'approved', 'changes_requested', 'declined', 'revoked', 'expired');--> statement-breakpoint
CREATE TYPE "public"."business_responder_role" AS ENUM('owner', 'manager', 'staff_of_business', 'other');--> statement-breakpoint
CREATE TYPE "public"."photo_permission" AS ENUM('own_photo', 'uploader_rights', 'business_consent', 'licensed');--> statement-breakpoint
ALTER TYPE "public"."submission_origin" ADD VALUE 'business';--> statement-breakpoint
CREATE TABLE "business_invite_photos" (
	"invite_id" uuid NOT NULL,
	"photo_id" uuid NOT NULL,
	"decision" "business_invite_photo_decision" DEFAULT 'pending' NOT NULL,
	"uploaded_by_business" boolean DEFAULT false NOT NULL,
	CONSTRAINT "business_invite_photos_invite_id_photo_id_pk" PRIMARY KEY("invite_id","photo_id")
);
--> statement-breakpoint
CREATE TABLE "business_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"place_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"token_hint" text NOT NULL,
	"status" "business_invite_status" DEFAULT 'sent' NOT NULL,
	"auto_publish" boolean DEFAULT true NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"opened_at" timestamp with time zone,
	"responded_at" timestamp with time zone,
	"responder_name" text,
	"responder_role" "business_responder_role",
	"responder_contact" text,
	"response_note" text,
	"requested_changes" jsonb,
	"attention" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"submission_id" uuid,
	CONSTRAINT "business_invites_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "photo_permissions" (
	"photo_id" uuid PRIMARY KEY NOT NULL,
	"permission" "photo_permission" NOT NULL,
	"invite_id" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "business_invite_photos" ADD CONSTRAINT "business_invite_photos_invite_id_business_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."business_invites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_invite_photos" ADD CONSTRAINT "business_invite_photos_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_invites" ADD CONSTRAINT "business_invites_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_invites" ADD CONSTRAINT "business_invites_created_by_id_staff_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."staff_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_invites" ADD CONSTRAINT "business_invites_submission_id_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_permissions" ADD CONSTRAINT "photo_permissions_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_permissions" ADD CONSTRAINT "photo_permissions_invite_id_business_invites_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."business_invites"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "business_invites_place_idx" ON "business_invites" USING btree ("place_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "business_invites_one_active_per_place" ON "business_invites" USING btree ("place_id") WHERE "business_invites"."status" in ('sent', 'opened');