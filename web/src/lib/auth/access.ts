import "server-only";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import { writeAudit } from "@/lib/audit";

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export type SignInTarget = { id: string; name: string; invited: boolean };

/**
 * The sign-in access rule. Returns who may receive a sign-in link for `email`, or null.
 *
 * - Only staff can sign in: no staff_users row means no link, and the caller must respond exactly
 *   as it would for a real address, so we never reveal whether an email is staff.
 * - Disabled staff get no link.
 * - Bootstrap: if the email is ADMIN_EMAIL and no admin exists yet, it is created as an active admin.
 */
export async function resolveSignInTarget(rawEmail: string): Promise<SignInTarget | null> {
  const email = normalizeEmail(rawEmail);

  const existing = await db.query.user.findFirst({ where: eq(user.email, email) });
  if (existing) {
    if (existing.status === "disabled") return null;
    return { id: existing.id, name: existing.name, invited: existing.status === "invited" };
  }

  const adminEmail = process.env.ADMIN_EMAIL ? normalizeEmail(process.env.ADMIN_EMAIL) : null;
  if (!adminEmail || email !== adminEmail) return null;

  return db.transaction(async (tx) => {
    const [{ admins }] = await tx.select({ admins: count() }).from(user).where(eq(user.role, "admin"));
    if (admins > 0) return null;
    const id = crypto.randomUUID();
    const [created] = await tx
      .insert(user)
      .values({ id, email, name: "Admin", role: "admin", status: "active" })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id, name: user.name });
    if (!created) return null; // lost a race with a concurrent request; the next attempt finds the row
    await writeAudit(tx, {
      actor: { type: "system" },
      action: "staff.bootstrap",
      entityType: "staff",
      entityId: created.id,
      after: { email, role: "admin" },
    });
    return { id: created.id, name: created.name, invited: false };
  });
}
