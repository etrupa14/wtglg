/**
 * Which photos SEO surfaces (structured data, Open Graph images, the score's photo factors) may use. Stricter than
 * the place page, city cards, /near and "What's next", which show every approved photo with its credit: anything we
 * hand to search engines and social cards must be a photo we hold rights to.
 *
 * Built around `photos.source` (where staff say it came from):
 * | source                                  | allowed for SEO                                                   |
 * |-----------------------------------------|-------------------------------------------------------------------|
 * | own_photo ("We took it")                | yes                                                               |
 * | owner_sent ("Owner sent it")            | yes                                                               |
 * | facebook / instagram / threads / website | only with a `business_consent` grant (the owner OK'd it through "Ask the business") |
 * | null (community or older uploads)       | the old rule: a grant (business_consent / own_photo / licensed), or a staff upload with no credit and no source link |
 * Any grant (business_consent, own_photo, licensed) also allows own_photo / owner_sent / null photos; `uploader_rights`
 * (a visitor's tick) never does.
 */
import type { PhotoSource } from "../photos/source";

export type PhotoRightsInput = {
  permission: "own_photo" | "uploader_rights" | "business_consent" | "licensed" | null;
  source: PhotoSource | null;
  submittedByStaff: boolean;
  sourceUrl: string | null;
  credit: string;
};

const GRANTS = new Set(["business_consent", "own_photo", "licensed"]);

export function isSeoPermittedPhoto(p: PhotoRightsInput): boolean {
  switch (p.source) {
    case "own_photo":
    case "owner_sent":
      return true;
    case "facebook":
    case "instagram":
    case "threads":
    case "website":
      // Copied from the business's own pages: only once the owner says yes.
      return p.permission === "business_consent";
    default:
      if (p.permission && GRANTS.has(p.permission)) return true;
      return p.submittedByStaff && !p.sourceUrl && !p.credit.trim();
  }
}
