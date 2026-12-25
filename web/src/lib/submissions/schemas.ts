import { z } from "zod";
import { inPhilippines, isShortMapsLink, parseLocation, type LatLng } from "./location";

const text = (label: string, max: number) => z.string().trim().max(max, `Keep ${label} under ${max} characters.`);

/** Where a place is: a coordinate pair (the "my location" button) or pasted text (coordinates or a Google Maps link). */
const locationInput = z.union([z.object({ lat: z.number(), lng: z.number() }), z.string()]);

function resolveLocation(value: z.infer<typeof locationInput>, ctx: z.RefinementCtx): LatLng {
  const fail = (message: string) => {
    ctx.addIssue({ code: "custom", message, path: [] });
    return z.NEVER;
  };
  if (typeof value === "string" && !value.trim()) return fail("Tell us where it is: paste a Google Maps link or use your location.");
  if (typeof value === "string" && isShortMapsLink(value)) {
    return fail("We couldn't open that shortened link. Paste the full Google Maps link, coordinates like 9.78, 126.15, or use your location.");
  }
  const point = typeof value === "string" ? parseLocation(value) : value;
  if (!point) return fail("We couldn't find a pin in that. Paste a Google Maps link, or coordinates like 9.78, 126.15.");
  if (!inPhilippines(point)) return fail("That pin doesn't look like it's in the Philippines.");
  return { lat: Math.round(point.lat * 1e6) / 1e6, lng: Math.round(point.lng * 1e6) / 1e6 };
}

export const location = locationInput.transform(resolveLocation);

const MAX_LINKS = 5;
/** Links as one text box or a list; split on whitespace and commas, deduplicated, capped. */
export const links = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (Array.isArray(v) ? v.join("\n") : (v ?? "")))
  .transform((v) => [...new Set(v.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean))])
  .pipe(z.array(z.string().max(300, "That link is too long.")).max(MAX_LINKS, `Add up to ${MAX_LINKS} links.`));

export const newPlaceSchema = z.object({
  name: text("the name", 120).min(1, "Enter the place's name."),
  destinationId: z.uuid("Pick a destination."),
  categoryId: z.uuid("Pick a category."),
  location,
  area: text("the area", 120).default(""),
  address: text("the address", 300).default(""),
  description: text("the description", 2000).default(""),
  why: text("this", 600).min(10, "Tell us a little more: what makes it good?"),
  links,
});
export type NewPlaceInput = z.input<typeof newPlaceSchema>;
export type NewPlaceData = z.output<typeof newPlaceSchema>;

/** Fields a visitor may propose to change on an existing place. Mirrors the place patch schema. */
export const EDITABLE_FIELDS = ["name", "description", "area", "address", "phone", "website", "hours", "tip"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

const editLimits: Record<EditableField, number> = { name: 120, description: 2000, area: 120, address: 300, phone: 40, website: 300, hours: 200, tip: 300 };

export const editSchema = z.object({
  changes: z
    .object({
      ...(Object.fromEntries(EDITABLE_FIELDS.map((f) => [f, text(f, editLimits[f]).optional()])) as Record<EditableField, z.ZodOptional<z.ZodString>>),
      location: location.optional(),
    })
    .strict(),
  note: text("the note", 500).default(""),
});
export type EditInput = z.input<typeof editSchema>;

export const REPORT_REASONS = ["owner_unlist", "photo_removal", "wrong_info", "closed", "duplicate", "inappropriate", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/**
 * Removal requests: the business (or a photographer) asks us to take something down. These are the only
 * reports that carry personal data (the requester's name and email, so staff can verify and reply).
 */
export const REQUEST_REASONS = ["owner_unlist", "photo_removal"] as const satisfies readonly ReportReason[];
export type RequestReason = (typeof REQUEST_REASONS)[number];
export const isRequestReason = (reason: unknown): reason is RequestReason => (REQUEST_REASONS as readonly unknown[]).includes(reason);

export const RELATIONSHIPS = ["owner", "manager", "photographer"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];

/** A photo removal request names one photo (or a few) of the place, or all of them. */
const MAX_PHOTOS_PER_REQUEST = 20;
const photosInput = z.union([z.literal("all"), z.array(z.uuid("Pick the photo.")).min(1, "Pick the photo.").max(MAX_PHOTOS_PER_REQUEST)]);

export const reportSchema = z
  .object({
    reason: z.enum(REPORT_REASONS, "Pick what's wrong."),
    note: text("the note", 500).default(""),
    name: text("your name", 120).default(""),
    email: z.string().trim().max(200, "That email is too long.").default(""),
    relationship: z.enum(RELATIONSHIPS, "Tell us how you're connected.").optional(),
    photos: photosInput.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.reason === "other" && !data.note) ctx.addIssue({ code: "custom", path: ["note"], message: "Tell us what's wrong." });
    if (!isRequestReason(data.reason)) return;
    if (!data.name) ctx.addIssue({ code: "custom", path: ["name"], message: "Enter your name so we can reply." });
    if (!data.email) ctx.addIssue({ code: "custom", path: ["email"], message: "Enter your email so we can check and reply." });
    else if (!z.email().safeParse(data.email).success) ctx.addIssue({ code: "custom", path: ["email"], message: "That doesn't look like an email address." });
    if (!data.relationship) ctx.addIssue({ code: "custom", path: ["relationship"], message: "Tell us how you're connected." });
    if (data.reason === "photo_removal" && !data.photos) ctx.addIssue({ code: "custom", path: ["photos"], message: "Pick the photo, or all photos." });
  })
  .transform((data) =>
    isRequestReason(data.reason)
      ? {
          reason: data.reason,
          note: data.note,
          requester: { name: data.name, email: data.email.toLowerCase(), relationship: data.relationship! },
          ...(data.reason === "photo_removal" ? { photos: data.photos! } : {}),
        }
      : { reason: data.reason, note: data.note },
  );
export type ReportInput = z.input<typeof reportSchema>;

export const decisionNoteSchema = z.string().trim().min(1, "Add a note so the decision is traceable.").max(500, "Keep the note under 500 characters.");

/** Zod issues keyed by form field (the first path segment, or the one under `changes`), first message wins. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const [first, second] = issue.path;
    out[String(first === "changes" ? (second ?? "form") : (first ?? "form"))] ??= issue.message;
  }
  return out;
}
