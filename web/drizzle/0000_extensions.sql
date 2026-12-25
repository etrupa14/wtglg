-- Geography types and distance queries (places, "near me", duplicate detection).
CREATE EXTENSION IF NOT EXISTS postgis;
--> statement-breakpoint
-- Trigram similarity for fuzzy name matching (place identity).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
-- Accent-insensitive matching ("Cabañas" = "Cabanas").
CREATE EXTENSION IF NOT EXISTS unaccent;
