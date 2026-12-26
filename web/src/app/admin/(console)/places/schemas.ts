import { z } from "zod";
import { applyLocationField, splitPastedCoordinates } from "./coordinates";

export const PLACE_STATUSES = ["pending", "approved", "rejected", "hidden", "merged"] as const;
export type PlaceStatus = (typeof PLACE_STATUSES)[number];

const text = (label: string, max: number) => z.string().trim().max(max, `Keep ${label} under ${max} characters.`).default("");
const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on" || v === "true");

const coordinate = (label: string, limit: number) =>
  z
    .string({ error: `Enter ${label}.` })
    .trim()
    .min(1, `Enter ${label}.`)
    .transform((v) => Number(v))
    .pipe(
      z
        .number({ error: `Enter ${label} as a number, e.g. 9.7869.` })
        .min(-limit, `${label} must be between -${limit} and ${limit}.`)
        .max(limit, `${label} must be between -${limit} and ${limit}.`),
    );

/** Fields shared by "create" and "edit". Limits mirror the service (BR-14); the service stays the authority. */
const fields = {
  categoryId: z.uuid("Choose a category."),
  name: z.string().trim().min(1, "Enter a name.").max(120, "Keep the name under 120 characters."),
  /** Legacy free text, posted back unchanged by the editor (see NeighbourhoodPicker). */
  area: text("the area", 120),
  /** "" = no neighbourhood; absent = leave as is. */
  neighbourhoodId: z
    .union([z.literal(""), z.uuid("Pick a neighbourhood from the list.")])
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
  /** "Add a new neighbourhood" in the editor: created (or matched by name/alias) on save. */
  newNeighbourhood: z.string().trim().max(60, "Keep the neighbourhood under 60 characters.").optional(),
  address: text("the address", 300),
  lat: coordinate("latitude", 90),
  lng: coordinate("longitude", 180),
  description: text("the description", 2000),
  tip: text("the tip", 300),
  hours: text("the hours", 200),
  phone: text("the phone", 40),
  website: text("the website", 300),
  isHiddenGem: checkbox,
  isCommunityPick: checkbox,
  /** Posted ("true"/"false") only by staff who may change it (place.approve); absent = leave as is. */
  authorVerified: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
};

/** Edit only: "false" removes Owner verified (staff can't turn it on; only the business's approval does). */
const ownerVerified = z
  .literal("false", "Only the business can mark a place as owner verified.")
  .optional()
  .transform((v) => (v === undefined ? undefined : (false as const)));

/** The tag chips post one hidden `tags` field: slugs joined by commas ("parking,small"). */
export const MAX_TAGS = 20;
const tagList = z
  .string()
  .transform((v) => [...new Set(v.split(",").map((t) => t.trim()).filter(Boolean))])
  .pipe(z.array(z.string().regex(/^[a-z0-9-]{1,60}$/, "Pick tags from the list.")).max(MAX_TAGS, `Pick at most ${MAX_TAGS} tags.`));

const identifierFields = {
  facebook: text("the Facebook link", 300),
  instagram: text("the Instagram link", 300),
  threads: text("the Threads link", 300),
  googlePlaceId: text("the Google place id", 300),
};

export const createFormSchema = z.object({
  destinationId: z.uuid("Choose a destination."),
  ...fields,
  ...identifierFields,
  tags: tagList.default([]),
  intent: z.enum(["pending", "approve"]).default("pending"),
});

/** `tags` absent = leave the place's tags alone; present (even empty) = replace them. */
export const editFormSchema = z.object({ id: z.uuid(), ...fields, ownerVerified, tags: tagList.optional() });

export const idSchema = z.uuid();

export const rejectSchema = z.object({ id: z.uuid(), note: z.string().trim().max(500, "Keep the note under 500 characters.").default("") });
export const mergeSchema = z.object({ id: z.uuid(), targetId: z.uuid("Choose the place to keep.") });

/** The live duplicate check: loose on purpose (half-typed forms), but still bounded. */
export const duplicateQuerySchema = z.object({
  name: z.string().trim().min(2).max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  destinationId: z.uuid().optional(),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(40).optional(),
  website: z.string().trim().max(300).optional(),
  facebook: z.string().trim().max(300).optional(),
  instagram: z.string().trim().max(300).optional(),
  threads: z.string().trim().max(300).optional(),
  googlePlaceId: z.string().trim().max(300).optional(),
  excludePlaceId: z.uuid().optional(),
});
export type DuplicateQuery = z.input<typeof duplicateQuerySchema>;

export const listFilterSchema = z.object({
  q: z.string().trim().max(120).catch(""),
  destination: z.uuid().optional().catch(undefined),
  category: z.uuid().optional().catch(undefined),
  status: z.enum(PLACE_STATUSES).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10000).catch(1),
});

/** FormData -> plain object. The single `location` box (or a pasted "lat, lng" pair) becomes both coordinates. */
export function formObject(formData: FormData): Record<string, unknown> {
  return splitPastedCoordinates(applyLocationField(Object.fromEntries(formData)));
}
