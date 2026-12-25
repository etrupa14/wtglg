import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { staffScopes, user } from "@/db/schema";
import { can, canAnywhere, type Action, type StaffActor } from "@/lib/permissions";
import { auth } from "./server";

export type Staff = StaffActor & { name: string; email: string };

/** Load the staff actor for a user id (fresh from the DB, so role/status changes apply immediately). */
export async function loadStaff(userId: string): Promise<Staff | null> {
  const row = await db.query.user.findFirst({ where: eq(user.id, userId) });
  if (!row) return null;
  const scopes = await db.select({ id: staffScopes.destinationId }).from(staffScopes).where(eq(staffScopes.staffId, userId));
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    scopedDestinationIds: scopes.map((s) => s.id),
  };
}

/** The signed-in, active staff member for this request, or null. Dynamic: call under <Suspense>. */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const current = await auth.api.getSession({ headers: await headers() });
  if (!current) return null;
  const staff = await loadStaff(current.user.id);
  return staff && staff.status === "active" ? staff : null;
});

/** For pages and server actions: redirects to the sign-in page when signed out. */
export async function requireStaff(): Promise<Staff> {
  const staff = await getStaff();
  if (!staff) redirect("/admin/sign-in");
  return staff;
}

/** Signed in AND allowed to do `action`; otherwise 404 (we don't advertise admin-only pages). */
export async function requireCan(action: Action, target: { destinationId?: string | null } = {}): Promise<Staff> {
  const staff = await requireStaff();
  if (!can(staff, action, target)) notFound();
  return staff;
}

/** Like `requireCan`, for list pages that are open to anyone who may act on at least one destination (rows are then scoped). */
export async function requireCanAnywhere(action: Action): Promise<Staff> {
  const staff = await requireStaff();
  if (!canAnywhere(staff, action)) notFound();
  return staff;
}
