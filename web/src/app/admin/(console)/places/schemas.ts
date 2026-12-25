import { z } from "zod";
import { splitPastedCoordinates } from "./coordinates";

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
  area: text("the area", 120),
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
};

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
  intent: z.enum(["pending", "approve"]).default("pending"),
});

export const editFormSchema = z.object({ id: z.uuid(), ...fields });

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

/** FormData -> plain object, with a pasted "lat, lng" pair split into both coordinates. */
export function formObject(formData: FormData): Record<string, unknown> {
  return splitPastedCoordinates(Object.fromEntries(formData));
}
