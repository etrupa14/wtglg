import "server-only";
import { parsePageLink } from "@/lib/imports/facebook";
import { normalizeFacebookUrl } from "@/lib/identity";
import { NOT_FACEBOOK_HELP, PAGE_LINK_HELP } from "./add-flow";

export type PageLinkCheck = { ok: true; ref: string; pageUrl: string; identifier: string } | { ok: false; message: string };

/** Step 1 validation: only a business Page link passes. `identifier` is how the place's Facebook link is stored for duplicate detection. */
export function checkPageLink(raw: string): PageLinkCheck {
  const parsed = parsePageLink(typeof raw === "string" ? raw : "");
  if (!parsed.ok) {
    const text = typeof raw === "string" ? raw.trim() : "";
    const unrelated = text !== "" && (parsed.reason === "not_facebook" || (parsed.reason === "invalid" && !/facebook\.com|fb\.com/i.test(text)));
    return { ok: false, message: unrelated ? NOT_FACEBOOK_HELP : PAGE_LINK_HELP };
  }
  const identifier = normalizeFacebookUrl(parsed.pageUrl);
  if (!identifier) return { ok: false, message: PAGE_LINK_HELP };
  return { ok: true, ref: parsed.ref, pageUrl: parsed.pageUrl, identifier };
}
