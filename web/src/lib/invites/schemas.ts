import { z } from "zod";

/**
 * What a business may send from its private preview. Shared by the server (validation) and the preview
 * page (labels, limits). No server-only imports here.
 */

export const RESPONDER_ROLES = ["owner", "manager", "staff_of_business", "other"] as const;
export type ResponderRole = (typeof RESPONDER_ROLES)[number];
export const RESPONDER_ROLE_LABEL: Record<ResponderRole, string> = {
  owner: "Owner",
  manager: "Manager",
  staff_of_business: "Staff of the business",
  other: "Other",
};

export const DECISIONS = ["approve", "changes", "decline"] as const;
export type Decision = (typeof DECISIONS)[number];

/** Fields a business can correct from the preview, in display order, with their limits (same as the place service). */
export const CHANGE_FIELDS = ["name", "description", "address", "phone", "website", "hours", "tip"] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];
export const CHANGE_LIMITS: Record<ChangeField, number> = { name: 120, description: 2000, address: 300, phone: 40, website: 300, hours: 200, tip: 300 };
export const CHANGE_LABEL: Record<ChangeField, string> = {
  name: "Name",
  description: "Description",
  address: "Address",
  phone: "Phone",
  website: "Website or page",
  hours: "Opening hours",
  tip: "Tip for visitors",
};

const PHONE = /^\+?[0-9][0-9\s\-()]{6,19}$/;

/** Email or phone number: one box, either is fine. */
export const contactSchema = z
  .string()
  .trim()
  .min(1, "Add an email or phone number so we can reach you.")
  .max(200, "That's too long for an email or phone number.")
  .refine((v) => z.email().safeParse(v).success || PHONE.test(v), "Enter a valid email or phone number.");

const changesSchema = z
  .object(
    Object.fromEntries(CHANGE_FIELDS.map((f) => [f, z.string().trim().max(CHANGE_LIMITS[f], `Keep this under ${CHANGE_LIMITS[f]} characters.`).optional()])) as Record<
      ChangeField,
      z.ZodOptional<z.ZodString>
    >,
  )
  .strict();

export const respondSchema = z
  .object({
    decision: z.enum(DECISIONS, "Choose what you'd like us to do."),
    name: z.string().trim().min(1, "Tell us your name.").max(120, "Keep your name under 120 characters."),
    role: z.enum(RESPONDER_ROLES, "Tell us how you're connected to the business."),
    contact: contactSchema,
    note: z.string().trim().max(1000, "Keep the note under 1000 characters.").default(""),
    /** Photo id -> OK to use. Photos not mentioned count as declined. */
    photos: z.record(z.uuid(), z.boolean()).default({}),
    changes: changesSchema.default({}),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.decision === "changes" && data.changes.name === "") ctx.addIssue({ code: "custom", path: ["changes", "name"], message: "The listing needs a name." });
  });
export type RespondInput = z.input<typeof respondSchema>;
export type RespondData = z.output<typeof respondSchema>;

/** Field errors keyed by form field ("contact", "changes.name", ...), first message wins. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[issue.path.map(String).join(".") || "form"] ??= issue.message;
  return out;
}
