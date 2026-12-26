"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/session";
import { INVITE_KINDS, InviteError, createInvite, markInviteHandled, revokeInvite, type InviteKind, type InviteMessages } from "@/lib/invites";
import { MissingAppUrlError, inviteOrigin } from "@/lib/invites/origin";
import { adminPlacePath } from "@/lib/places/admin-path";

export type CreateInviteResult =
  | { ok: true; kind: InviteKind; link: string; tokenHint: string; messages: InviteMessages }
  | { ok: false; error: string };
export type SimpleResult = { ok: true } | { ok: false; error: string };

const createInput = z.object({ placeId: z.uuid(), kind: z.enum(INVITE_KINDS), photoIds: z.array(z.uuid()).max(30), autoPublish: z.boolean() });

function failed(err: unknown): { ok: false; error: string } {
  if (err instanceof InviteError || err instanceof MissingAppUrlError) return { ok: false, error: err.message };
  console.error("[invites] staff action failed:", err instanceof Error ? err.name : "error");
  return { ok: false, error: "Something went wrong. Please try again." };
}

/** Creates the preview link. The raw link is returned this once and never stored. */
export async function createInviteAction(raw: unknown): Promise<CreateInviteResult> {
  const staff = await requireStaff();
  const parsed = createInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Pick photos from this place and try again." };
  try {
    const created = await createInvite(staff, parsed.data.placeId, { kind: parsed.data.kind, photoIds: parsed.data.photoIds, autoPublish: parsed.data.autoPublish, baseUrl: inviteOrigin(process.env, await headers()) });
    revalidatePath(await adminPlacePath(parsed.data.placeId));
    return { ok: true, kind: created.kind, link: created.link, tokenHint: created.tokenHint, messages: created.messages };
  } catch (err) {
    return failed(err);
  }
}

const ids = z.object({ inviteId: z.uuid(), placeId: z.uuid() });

export async function revokeInviteAction(raw: unknown): Promise<SimpleResult> {
  const staff = await requireStaff();
  const parsed = ids.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Invite not found." };
  try {
    await revokeInvite(staff, parsed.data.inviteId);
    revalidatePath(await adminPlacePath(parsed.data.placeId));
    return { ok: true };
  } catch (err) {
    return failed(err);
  }
}

export async function markHandledAction(raw: unknown): Promise<SimpleResult> {
  const staff = await requireStaff();
  const parsed = ids.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Invite not found." };
  try {
    await markInviteHandled(staff, parsed.data.inviteId);
    revalidatePath(await adminPlacePath(parsed.data.placeId));
    revalidatePath("/admin/review");
    return { ok: true };
  } catch (err) {
    return failed(err);
  }
}
