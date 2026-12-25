import { z } from "zod";
import { identifiersFromFields, type Identifier, type IdentifierFields } from "../identity";
import { location as locationSchema } from "../submissions/schemas";
import { MAX_POST_URL, normalizePostUrl } from "./url";

import { MAX_PLACES_PER_IMPORT } from "./client";
export { MAX_PLACES_PER_IMPORT };

const text = (label: string, max: number) => z.string().trim().max(max, `Keep ${label} under ${max} characters.`).default("");
const link = (label: string) => z.string().trim().max(300, `That ${label} is too long.`).default("");

/** One place named in a post: the facts only. There is deliberately no field for post text, names of people or photos. */
export const importPlaceSchema = z.object({
  name: z.string().trim().min(1, "Enter the place's name.").max(120, "Keep the name under 120 characters."),
  destinationId: z.uuid("Pick a destination."),
  categoryId: z.uuid("Pick a category."),
  pin: locationSchema,
  area: text("the area", 120),
  address: text("the address", 300),
  description: text("the description", 500),
  hours: text("the hours", 200),
  facebook: link("Facebook link"),
  instagram: link("Instagram link"),
  threads: link("Threads link"),
  website: link("website"),
  phone: z.string().trim().max(40, "That phone number is too long.").default(""),
});
export type ImportPlaceInput = z.input<typeof importPlaceSchema>;
export type ImportPlaceData = z.output<typeof importPlaceSchema>;

export const urlSchema = z
  .string()
  .trim()
  .min(1, "Paste the link to the post.")
  .max(MAX_POST_URL, "That link is too long.")
  .transform((raw, ctx) => {
    const normalized = normalizePostUrl(raw);
    if (!normalized) {
      ctx.addIssue({ code: "custom", message: "That doesn't look like a web link. Paste the post's address (https://...)." });
      return z.NEVER;
    }
    return normalized;
  });

const FIELD_HELP: Record<string, string> = {
  facebook: "Use the business's own page link, not a post, group or personal profile.",
  instagram: "Use the business's @handle or profile link, not a post.",
  threads: "Use the business's @handle or profile link, not a post.",
  website: "Use the business's own website (social pages go in their own boxes).",
  phone: "That doesn't look like a valid phone number.",
};

/** Business identifiers typed by staff. Each filled box must read as an identifier; Threads must be a profile, never a post (it would name a person). */
export function checkIdentifiers(data: ImportPlaceData): { identifiers: Identifier[]; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const identifiers: Identifier[] = [];
  for (const field of ["facebook", "instagram", "threads", "website", "phone"] as const) {
    const value = data[field];
    if (!value) continue;
    const found = identifiersFromFields({ [field]: value } as IdentifierFields);
    const threadsPost = field === "threads" && /\/(post|t)\//i.test(value);
    if (!found.length || threadsPost) errors[field] = FIELD_HELP[field];
    else identifiers.push(...found);
  }
  return { identifiers, errors };
}

/** Canonical, fetch-free links for the payload; `extractIdentifiers` reads every one of them back to the same identifier. */
export function linksFor(identifiers: readonly Identifier[]): string[] {
  return identifiers.flatMap((i) => {
    switch (i.kind) {
      case "facebook_url": return [`https://${i.valueNormalized}`];
      case "instagram_handle": return [`https://instagram.com/${i.valueNormalized}`];
      case "threads_handle": return [`https://threads.net/@${i.valueNormalized}`];
      case "website_domain": return [`https://${i.valueNormalized}`];
      case "phone": return [i.valueNormalized];
      default: return [];
    }
  });
}
