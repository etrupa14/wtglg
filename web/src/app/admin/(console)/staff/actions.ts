"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireCan } from "@/lib/auth/session";
import { requestSignInLink } from "@/lib/auth/link";
import { changeRole, inviteStaff, setDisabled } from "@/lib/auth/staff-admin";
import { errorCode } from "@/lib/log";
import { failed, invalid, type ActionState } from "../../_lib/form";
import { STAFF_ROLES, inviteSchema } from "../../_lib/schemas";
import { z } from "zod";

export async function invite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const actor = await requireCan("staff.manage");
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error, formData);

  const result = await inviteStaff(actor, parsed.data);
  if (!result.ok) return failed(result.error, formData, result.field ? { [result.field]: result.error } : undefined);

  let message = `Invited ${result.email}. They'll get an email with a sign-in link.`;
  try {
    await requestSignInLink(result.email, await headers(), { awaitSend: true });
  } catch (err) {
    console.error("[staff] invite email failed:", errorCode(err));
    message = `Invited ${result.email}, but the email could not be sent. Ask them to request a link on the sign-in page.`;
  }
  revalidatePath("/admin/staff");
  return { ok: true, message };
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
