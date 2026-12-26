-- Business invite scenario (2026-12-26): 'ask_first' (private preview before the place is public, the existing flow)
-- or 'published' (the place is already live; the link tells the business it's up and what they can do).
-- Existing rows default to 'ask_first'.
CREATE TYPE "public"."business_invite_kind" AS ENUM('ask_first', 'published');--> statement-breakpoint
ALTER TABLE "business_invites" ADD COLUMN "kind" "business_invite_kind" DEFAULT 'ask_first' NOT NULL;