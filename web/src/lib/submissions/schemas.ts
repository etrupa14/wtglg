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
    return fail("That's a shortened link. Open it, then copy the full address from the browser, or use your location instead.");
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

export const REPORT_REASONS = ["closed", "duplicate", "inappropriate", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const reportSchema = z.object({
  reason: z.enum(REPORT_REASONS, "Pick what's wrong."),
  note: text("the note", 500).default(""),
});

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
