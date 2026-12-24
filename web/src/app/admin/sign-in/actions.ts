"use server";

import { headers } from "next/headers";
import { requestSignInLink } from "@/lib/auth/link";
import { emailSchema } from "../_lib/schemas";
import { failed, type ActionState } from "../_lib/form";

/** Same response for every well-formed address: staff or not, disabled or not. */
export async function requestSignIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return failed("Enter a valid email address.", formData, { email: "Enter a valid email address." });
  try {
    await requestSignInLink(parsed.data, await headers());
  } catch (err) {
    // Never surface the reason: an error here must not distinguish staff from non-staff.
    console.error("[auth] sign-in request failed:", err instanceof Error ? err.message : err);
  }
  return { ok: true, message: "If that address belongs to the team, a sign-in link is on its way." };
}
