import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staffScopes, user } from "@/db/schema";
import type { StaffActor } from "@/lib/permissions";

/** A staff actor for a user id, fresh from the database (role, status and scopes as they are now). Null when the user is gone. For background work that acts on a staff member's behalf. */
export async function loadStaffActor(staffId: string): Promise<StaffActor | null> {
  const [row] = await db.select({ id: user.id, role: user.role, status: user.status }).from(user).where(eq(user.id, staffId)).limit(1);
  if (!row) return null;
  const scopes = await db.select({ id: staffScopes.destinationId }).from(staffScopes).where(eq(staffScopes.staffId, staffId));
  return { ...row, scopedDestinationIds: scopes.map((s) => s.id) };
}
