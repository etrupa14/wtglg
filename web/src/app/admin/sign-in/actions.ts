"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { googleConfig } from "@/lib/auth/google";
import { auth } from "@/lib/auth/server";
import { requestSignInLink, signInIpAllowed } from "@/lib/auth/link";
import { errorCode } from "@/lib/log";
import { emailSchema } from "../_lib/schemas";
import { failed, type ActionState } from "../_lib/form";

/** Same response for every well-formed address: staff or not, disabled or not. */
export async function requestSignIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return failed("Enter a valid email address.", formData, { email: "Enter a valid email address." });
  try {
    const h = await headers();
    // Over the per-IP limit: answer exactly as for any other address, send nothing.
    if (signInIpAllowed(h)) await requestSignInLink(parsed.data, h);
  } catch (err) {
    // Never surface the reason: an error here must not distinguish staff from non-staff.
    console.error("[auth] sign-in request failed:", errorCode(err));
  }
  return { ok: true, message: "If that address belongs to the team, a sign-in link is on its way." };
}

/** Off to Google. It comes back to /api/auth/callback/google, which lets in only people who are already on the team. */
export async function continueWithGoogle(): Promise<void> {
  const h = await headers();
  let to = "/admin/sign-in?error=google";
  if (googleConfig() && signInIpAllowed(h)) {
    try {
      const res = await auth.api.signInSocial({ body: { provider: "google", callbackURL: "/admin", errorCallbackURL: "/admin/sign-in", disableRedirect: true }, headers: h });
      if (res.url) to = res.url;
    } catch (err) {
      console.error("[auth] Google sign-in could not start:", errorCode(err));
    }
  }
  redirect(to);
}
