import { icons } from "lucide-react";
import { z } from "zod";

/** Lowercase, hyphen-separated: "el-nido", "metro-manila-2". */
export const slugSchema = z
  .string()
  .trim()
  .min(1, "Enter a slug.")
  .max(60, "Keep the slug under 60 characters.")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens, e.g. el-nido.");

const text = (label: string, max = 120) =>
  z.string().trim().min(1, `Enter ${label}.`).max(max, `Keep ${label} under ${max} characters.`);

/** HTML checkboxes are absent from the form data when unticked. */
const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

const int = (label: string) =>
  z.coerce.number({ error: `Enter ${label} as a number.` }).int(`${label} must be a whole number.`).min(-100000).max(100000);

const coordinate = (label: string, limit: number) =>
  z.coerce
    .number({ error: `Enter ${label} as a number.` })
    .min(-limit, `${label} must be between -${limit} and ${limit}.`)
    .max(limit, `${label} must be between -${limit} and ${limit}.`);

export const DESTINATION_KINDS = ["city", "municipality", "island", "area"] as const;
export const ISLAND_GROUPS = ["Luzon", "Visayas", "Mindanao"] as const;

/**
 * A destination slug is the first URL segment (/siargao), so it must not shadow a top-level route:
 * every folder and metadata file under src/app, plus names reserved for common crawler/static files.
 * Keep in step with src/app when adding a top-level route.
 */
export const RESERVED_DESTINATION_SLUGS: readonly string[] = [
  "about", "admin", "api", "near", "plans", "suggest", "terms", "privacy", "removal", "preview", "p", "not-found", "manifest", "favicon", "robots", "sitemap", "_next", "static", "public",
];

export const destinationSchema = z.object({
  slug: slugSchema.refine((s) => !RESERVED_DESTINATION_SLUGS.includes(s), { message: "That slug is reserved for a page of the site. Choose another." }),
  name: text("a name"),
  kind: z.enum(DESTINATION_KINDS, { error: "Choose a kind." }),
  province: text("a province"),
  islandGroup: z.enum(ISLAND_GROUPS, { error: "Choose an island group." }),
  lat: coordinate("Latitude", 90),
  lng: coordinate("Longitude", 180),
  tagline: z.string().trim().max(160, "Keep the tagline under 160 characters."),
  isActive: checkbox,
  sortOrder: int("Sort order"),
});

const kebabToPascal = (s: string) =>
  s
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("");

/** A lucide icon name in kebab-case ("bed-double"); empty is allowed (no icon). */
export const iconSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && kebabToPascal(v) in icons), {
    message: "Unknown icon. Use a lucide icon name such as utensils or bed-double.",
  });

export const categorySchema = z.object({
  slug: slugSchema,
  name: text("a name", 60),
  plural: text("a plural name", 60),
  icon: iconSchema,
  sortOrder: int("Sort order"),
});

export const STAFF_ROLES = ["admin", "moderator", "collaborator"] as const;

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254));

export const inviteSchema = z.object({
  name: text("a name", 80),
  email: emailSchema,
  role: z.enum(STAFF_ROLES, { error: "Choose a role." }),
});
