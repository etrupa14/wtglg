import "server-only";
import { and, eq, isNotNull } from "drizzle-orm";
import { places } from "@/db/schema";
import { writeAudit, type AuditEntry } from "../audit";
import type { Executor } from "./db";

/**
 * "Owner verified": the business approved its page through its private preview link ("Ask the business").
 *
 * - Set when the business answers Approve as its owner or a manager (lib/invites respond), pointing at that invite.
 *   An approval from staff of the business or someone else still records consent, but sets no badge.
 * - Cleared when the business later declines a link or takes its live page down ("Already published" link), when staff accept the owner's request to be unlisted, or by staff
 *   with place.approve in the editor (updatePlace `ownerVerified: false`).
 * Both changes are audited on the place: `place.owner_verify` / `place.owner_unverify` (with the reason).
 * The caller revalidates public pages after its transaction commits.
 */

export type OwnerUnverifyReason = "business_declined" | "business_take_down" | "owner_unlist_request" | "staff";

/** Responder roles whose approval makes a place Owner verified. Staff of the business and others can approve the
 * listing and its photos, but the badge says the owner checked it, so only the owner or a manager sets it. */
export const OWNER_VERIFY_ROLES = ["owner", "manager"] as const;
export type ResponderRole = "owner" | "manager" | "staff_of_business" | "other";

export function canOwnerVerify(role: ResponderRole | null | undefined): boolean {
  return (OWNER_VERIFY_ROLES as readonly string[]).includes(role ?? "");
}

/** Marks the place owner verified by `inviteId` (a new approval replaces an earlier one; the date moves to now). */
export async function setOwnerVerified(executor: Executor, placeId: string, inviteId: string, actor: AuditEntry["actor"], at = new Date()): Promise<void> {
  const [before] = await executor
    .select({ at: places.ownerVerifiedAt, inviteId: places.ownerVerifiedInviteId })
    .from(places)
    .where(eq(places.id, placeId));
  if (!before) return;
  await executor.update(places).set({ ownerVerifiedAt: at, ownerVerifiedInviteId: inviteId }).where(eq(places.id, placeId));
  await writeAudit(executor, {
    actor,
    action: "place.owner_verify",
    entityType: "place",
    entityId: placeId,
    before: { ownerVerifiedAt: before.at?.toISOString() ?? null, ownerVerifiedInviteId: before.inviteId },
    after: { ownerVerifiedAt: at.toISOString(), ownerVerifiedInviteId: inviteId },
  });
}

/** Removes the badge. Returns false (and writes nothing) when the place wasn't owner verified. */
export async function clearOwnerVerified(executor: Executor, placeId: string, actor: AuditEntry["actor"], reason: OwnerUnverifyReason): Promise<boolean> {
  const [before] = await executor
    .select({ at: places.ownerVerifiedAt, inviteId: places.ownerVerifiedInviteId })
    .from(places)
    .where(and(eq(places.id, placeId), isNotNull(places.ownerVerifiedAt)));
  if (!before) return false;
  await executor.update(places).set({ ownerVerifiedAt: null, ownerVerifiedInviteId: null }).where(eq(places.id, placeId));
  await writeAudit(executor, {
    actor,
    action: "place.owner_unverify",
    entityType: "place",
    entityId: placeId,
    before: { ownerVerifiedAt: before.at?.toISOString() ?? null, ownerVerifiedInviteId: before.inviteId },
    after: { ownerVerifiedAt: null, ownerVerifiedInviteId: null, reason },
  });
  return true;
}
