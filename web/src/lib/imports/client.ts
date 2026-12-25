/** What client components may import: pure helpers only (no server-only code, no database). */
export { PLATFORM_LABEL, detectPlatform, importedFromLabel, normalizePostUrl, type ImportPlatform } from "./url";

export const MAX_PLACES_PER_IMPORT = 10;
