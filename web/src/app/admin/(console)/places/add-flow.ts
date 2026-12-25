import type { FacebookPageDetails } from "@/lib/imports/facebook";

/** Pure helpers for the two-step "add a place from its Facebook page" flow. Safe to import from client code. */

export const PAGE_LINK_HELP = "Paste the business's Facebook page link (not a post or group).";
export const NOT_FACEBOOK_HELP = "That isn't a Facebook link. " + PAGE_LINK_HELP;
export const FETCH_FALLBACK = "Couldn't read the page automatically, so fill in the basics.";

export type FacebookField = "name" | "description" | "address" | "phone" | "website" | "hours" | "location";

export type Prefill = {
  values: Partial<Record<FacebookField, string>>;
  /** Fields that came from Facebook, to mark "From Facebook". */
  fromFacebook: FacebookField[];
  /** Facebook's own category label, shown as a hint under Category. */
  categoryHint: string;
};

export const EMPTY_PREFILL: Prefill = { values: {}, fromFacebook: [], categoryHint: "" };

const FIELDS: readonly FacebookField[] = ["name", "description", "address", "phone", "website", "hours", "location"];

/** Page details -> form fields. Only non-empty values are kept; a missing page (fetch not set up or failed) is an empty prefill. */
export function prefillFromPage(page: FacebookPageDetails | null): Prefill {
  if (!page) return EMPTY_PREFILL;
  const source: Record<FacebookField, string> = {
    name: page.name,
    description: page.description,
    address: page.address,
    phone: page.phone,
    website: page.website,
    hours: page.hours,
    location: page.pin,
  };
  const values: Prefill["values"] = {};
  const fromFacebook: FacebookField[] = [];
  for (const f of FIELDS) {
    const v = source[f].trim();
    if (v) {
      values[f] = v;
      fromFacebook.push(f);
    }
  }
  return { values, fromFacebook, categoryHint: page.categoryHint.trim() };
}
