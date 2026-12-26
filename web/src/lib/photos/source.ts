/**
 * Where a photo came from ("Where's this from?"), shared by the staff uploaders, the server and the SEO photo rule.
 * Pure and client-safe. Staff download the business's own shots from its socials or website and upload them by hand;
 * own_photo is "We took it", owner_sent is "Owner sent it".
 */
/** Order = the order of the chips. The database enum `photo_source` is built from this list (src/db/schema.ts). */
export const PHOTO_SOURCES = ["facebook", "instagram", "threads", "website", "own_photo", "owner_sent"] as const;
export type PhotoSource = (typeof PHOTO_SOURCES)[number];

export const SOURCE_LABELS: Record<PhotoSource, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  threads: "Threads",
  website: "Website",
  own_photo: "We took it",
  owner_sent: "Owner sent it",
};

/** Copied from the business's own pages: needs the staff checklist, and isn't used for search until the owner OKs it. */
export const BORROWED_SOURCES: ReadonlySet<PhotoSource> = new Set(["facebook", "instagram", "threads", "website"]);

export function isPhotoSource(value: unknown): value is PhotoSource {
  return typeof value === "string" && (PHOTO_SOURCES as readonly string[]).includes(value);
}

/** Social or website: staff must tick the checklist before uploading. */
export function needsChecklist(source: PhotoSource | null | undefined): boolean {
  return !!source && BORROWED_SOURCES.has(source);
}

/** The credit we fill in when staff leave it empty: "Yohannes Cafe on Instagram", "Yohannes Cafe website", "wtggrlg". */
export function autoCredit(source: PhotoSource, placeName: string): string {
  const name = placeName.trim();
  switch (source) {
    case "facebook":
    case "instagram":
    case "threads":
      return `${name} on ${SOURCE_LABELS[source]}`;
    case "website":
      return `${name} website`;
    case "own_photo":
      return "wtggrlg";
    case "owner_sent":
      return name;
  }
}

/** The credit to store: what staff typed, else the automatic one for the source, else nothing. */
export function creditFor(typed: string | null | undefined, source: PhotoSource | null | undefined, placeName: string): string {
  const credit = typed?.trim() ?? "";
  if (credit) return credit;
  return source ? autoCredit(source, placeName) : "";
}

/** In a batch, one choice applies to every photo unless that photo has its own. */
export function effectiveSource(batch: PhotoSource | null, override: PhotoSource | null | undefined): PhotoSource | null {
  return override ?? batch;
}

/** "Link to the post": an http(s) URL (the server validates it again). */
export function isPostUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** What staff check before uploading a photo taken from the business's socials or website. Short, plain words. */
export const SOURCE_CHECKLIST = {
  take: "Take the business's own shots: food, the room, the counter.",
  skip: [
    "watermarked photos",
    "photographer or blogger credits (\u201c\u{1F4F8} @someone\u201d)",
    "stock images",
    "posters with other brands",
    "close-up faces of customers or kids",
  ],
  tick: "I checked this",
} as const;

/** Remembered per staff browser, so the next batch starts with the last choice. */
export const SOURCE_STORAGE_KEY = "wtg:photo-source";
