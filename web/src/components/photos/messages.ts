import type { PhotoErrorCode } from "./types";

/** What to tell people when an upload step fails. Every intake code has an entry (the Record forces it). */
const MESSAGES: Record<PhotoErrorCode, string> = {
  rights_required: "Please confirm you took this photo, or have the owner's permission to share it.",
  invalid: "We couldn't accept that photo. Check the caption and try again.",
  place_not_found: "We couldn't find this place any more. Reload the page and try again.",
  photo_not_found: "We lost track of this upload. Please start again.",
  upload_missing: "The photo didn't finish uploading. Check your connection and try again.",
  upload_invalid: "That file isn't a photo we can use. Try a JPEG, PNG or WebP under 15 MB.",
  already_confirmed: "That photo was already sent. If it doesn't show up after review, upload it again.",
  not_approved: "That photo isn't approved yet.",
  not_processed: "That photo is still being prepared. Try again in a moment.",
  place_unavailable: "This place isn't taking photos any more.",
  forbidden: "You don't have permission to add photos here.",
  checklist_required: "Tick \u201cI checked this\u201d first: it's needed for photos from the business's socials or website.",
  rate_limited: "You've sent a lot of photos recently. Please try again a little later.",
  unexpected: "Something went wrong on our side. Please try again.",
};

export function photoErrorMessage(code: PhotoErrorCode): string {
  return MESSAGES[code] ?? MESSAGES.unexpected;
}
