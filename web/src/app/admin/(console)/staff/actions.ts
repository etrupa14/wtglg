"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireCan, type Staff } from "@/lib/auth/session";
import { requestSignInLink } from "@/lib/auth/link";
import { googleConfig } from "@/lib/auth/google";
import { changeRole, inviteStaff, setDisabled } from "@/lib/auth/staff-admin";
import type { StaffRole } from "@/lib/permissions";
import { errorCode } from "@/lib/log";
import { failed, invalid, type ActionState } from "../../_lib/form";
import { STAFF_ROLES, emailSchema, inviteSchema } from "../../_lib/schemas";
import { z } from "zod";

export async function invite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("staff.manage");
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  const state = await sendInvite(actor, parsed.data, formData);
  if (state.ok) revalidatePath("/admin/staff");
  return state;
}

async function sendInvite(actor: Staff, input: { email: string; name: string; role: StaffRole }, formData: FormData): Promise<ActionState> {
  const result = await inviteStaff(actor, input);
  if (!result.ok) return failed(result.error, formData, result.field ? { [result.field]: result.error } : undefined);

  let message = `Invited ${result.email}. They'll get an email with a sign-in link.`;
  try {
    await requestSignInLink(result.email, await headers(), { awaitSend: true });
  } catch (err) {
    console.error("[staff] invite email failed:", errorCode(err));
    const page = `${(process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "")}/admin/sign-in`;
    message = googleConfig()
      ? `${result.email} is on the team, but our email didn't go out. Message them yourself: open ${page} and tap "Continue with Google" with ${result.email}.`
      : `Invited ${result.email}, but the email could not be sent. Ask them to request a link on the sign-in page.`;
  }
  return { ok: true, message };
}

/**
 * Invite someone who suggested places, with the email and nickname they left. Always as a collaborator. The page isn't
 * refreshed: their row would go, and with it the message saying what to do next.
 */
export async function inviteSuggester(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("staff.manage");
  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return failed("That email doesn't look right.", formData);
  const nickname = String(formData.get("name") ?? "").trim().slice(0, 80);
  return sendInvite(actor, { email: email.data, name: nickname || email.data.split("@")[0], role: "collaborator" }, formData);
}

const idSchema = z.string().min(1);

export async function updateRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("staff.manage");
  const parsed = z.object({ staffId: idSchema, role: z.enum(STAFF_ROLES) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const result = await changeRole(actor, parsed.data.staffId, parsed.data.role);
  if (!result.ok) return { error: result.error };
  revalidatePath("/admin/staff");
  return { ok: true, message: "Role updated." };
}

export async function updateStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("staff.manage");
  const parsed = z.object({ staffId: idSchema, to: z.enum(["disable", "enable"]) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);
  const result = await setDisabled(actor, parsed.data.staffId, parsed.data.to === "disable");
  if (!result.ok) return { error: result.error };
  revalidatePath("/admin/staff");
  return { ok: true, message: parsed.data.to === "disable" ? "Disabled." : "Re-enabled." };
}
