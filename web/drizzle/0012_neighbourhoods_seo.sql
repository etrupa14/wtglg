CREATE TYPE "public"."seo_page_kind" AS ENUM('topic', 'neighbourhood', 'neighbourhood_topic');--> statement-breakpoint
CREATE TABLE "neighbourhoods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"destination_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seo_page_places" (
	"path" text NOT NULL,
	"place_id" uuid NOT NULL,
	CONSTRAINT "seo_page_places_path_place_id_pk" PRIMARY KEY("path","place_id")
);
--> statement-breakpoint
CREATE TABLE "seo_pages" (
	"path" text PRIMARY KEY NOT NULL,
	"kind" "seo_page_kind" NOT NULL,
	"destination_id" uuid NOT NULL,
	"neighbourhood_id" uuid,
	"topic" text,
	"place_count" integer DEFAULT 0 NOT NULL,
	"indexable" boolean DEFAULT false NOT NULL,
	"lastmod" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notify_pending" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seo_place_scores" (
	"place_id" uuid PRIMARY KEY NOT NULL,
	"score" integer NOT NULL,
	"breakdown" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"missing" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"input_hash" text NOT NULL,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notify_pending" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "places" ADD COLUMN "neighbourhood_id" uuid;--> statement-breakpoint
ALTER TABLE "neighbourhoods" ADD CONSTRAINT "neighbourhoods_destination_id_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_page_places" ADD CONSTRAINT "seo_page_places_path_seo_pages_path_fk" FOREIGN KEY ("path") REFERENCES "public"."seo_pages"("path") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "seo_page_places" ADD CONSTRAINT "seo_page_places_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_pages" ADD CONSTRAINT "seo_pages_destination_id_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_pages" ADD CONSTRAINT "seo_pages_neighbourhood_id_neighbourhoods_id_fk" FOREIGN KEY ("neighbourhood_id") REFERENCES "public"."neighbourhoods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seo_place_scores" ADD CONSTRAINT "seo_place_scores_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "neighbourhoods_destination_slug_key" ON "neighbourhoods" USING btree ("destination_id","slug");--> statement-breakpoint
CREATE INDEX "seo_page_places_place_idx" ON "seo_page_places" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "seo_pages_destination_idx" ON "seo_pages" USING btree ("destination_id");--> statement-breakpoint
ALTER TABLE "places" ADD CONSTRAINT "places_neighbourhood_id_neighbourhoods_id_fk" FOREIGN KEY ("neighbourhood_id") REFERENCES "public"."neighbourhoods"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "places_neighbourhood_idx" ON "places" USING btree ("neighbourhood_id");