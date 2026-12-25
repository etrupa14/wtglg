import type { z } from "zod";

/** What every admin server action returns to its form (see ActionForm). */
export type ActionState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Echo of what was submitted, so a failed submit doesn't wipe the form. */
  values?: Record<string, string>;
};

export const idle: ActionState = {};

export function formValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string" && !k.startsWith("$ACTION")) out[k] = v;
  return out;
}

export function invalid(error: z.ZodError, formData: FormData): ActionState {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fieldErrors[key] ??= issue.message;
  }
  return { error: "Fix the highlighted fields.", fieldErrors, values: formValues(formData) };
}

export function failed(error: string, formData: FormData, fieldErrors?: Record<string, string>): ActionState {
  return { error, fieldErrors, values: formValues(formData) };
}

/** Postgres unique violation (23505), possibly wrapped by the driver/ORM. */
export function isUniqueViolation(err: unknown): boolean {
  let e: unknown = err;
  for (let i = 0; e && i < 4; i++) {
    if (typeof e === "object" && "code" in e && (e as { code?: unknown }).code === "23505") return true;
    e = typeof e === "object" ? (e as { cause?: unknown }).cause : undefined;
  }
  return false;
}
