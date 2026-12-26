import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { session, user } from "@/db/schema";
import { linkGuestsToStaff } from "@/lib/guests/suggesters";
import { writeAudit } from "@/lib/audit";
import { can, type StaffActor, type StaffRole } from "@/lib/permissions";
import { normalizeEmail } from "./access";

/** Staff management. Callers pass the acting staff member; every function re-checks "staff.manage". */
export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; field?: string };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Locks every admin row (in id order, so concurrent changes queue instead of deadlocking) and returns
 * the ids of the active ones. Call before locking the target row. Two admins demoting each other at
 * the same moment therefore serialise, and the second sees the first one's result.
 */
async function lockActiveAdmins(tx: Tx): Promise<string[]> {
  const admins = await tx.select({ id: user.id, status: user.status }).from(user).where(eq(user.role, "admin")).orderBy(asc(user.id)).for("update");
  return admins.filter((a) => a.status === "active").map((a) => a.id);
}

const lastAdmin = { ok: false, error: "There must be at least one active admin." } as const;

const forbidden = { ok: false, error: "You don't have permission to manage staff." } as const;

export async function inviteStaff(
  actor: StaffActor,
  input: { email: string; name: string; role: StaffRole },
): Promise<Result<{ id: string; email: string }>> {
  if (!can(actor, "staff.manage")) return forbidden;
  const email = normalizeEmail(input.email);
  const id = crypto.randomUUID();
  const inserted = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(user)
      .values({ id, email, name: input.name.trim(), role: input.role, status: "invited", invitedById: actor.id })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });
    if (!row) return false;
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "staff.invite",
      entityType: "staff",
      entityId: id,
      after: { email, name: input.name.trim(), role: input.role },
    });
    await linkGuestsToStaff(tx, email, id);
    return true;
  });
  if (!inserted) return { ok: false, error: "That email is already on the team.", field: "email" };
  return { ok: true, id, email };
}

export async function changeRole(actor: StaffActor, staffId: string, role: StaffRole): Promise<Result> {
  if (!can(actor, "staff.manage")) return forbidden;
  if (staffId === actor.id) return { ok: false, error: "You can't change your own role." };
  return db.transaction(async (tx) => {
    const activeAdmins = await lockActiveAdmins(tx);
    const [before] = await tx.select().from(user).where(eq(user.id, staffId)).for("update");
    if (!before) return { ok: false, error: "Staff member not found." } as const;
    if (before.role === role) return { ok: true } as const;
    if (before.role === "admin" && activeAdmins.every((id) => id === staffId)) return lastAdmin;
    await tx.update(user).set({ role }).where(eq(user.id, staffId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: "staff.role_change",
      entityType: "staff",
      entityId: staffId,
      before: { role: before.role },
      after: { role },
    });
    return { ok: true } as const;
  });
}

/** Disabling ends all of the person's sessions straight away. Re-enabling restores active (or invited, if they never signed in). */
export async function setDisabled(actor: StaffActor, staffId: string, disabled: boolean): Promise<Result> {
  if (!can(actor, "staff.manage")) return forbidden;
  if (staffId === actor.id) return { ok: false, error: "You can't disable your own account." };
  return db.transaction(async (tx) => {
    const activeAdmins = await lockActiveAdmins(tx);
    const [before] = await tx.select().from(user).where(eq(user.id, staffId)).for("update");
    if (!before) return { ok: false, error: "Staff member not found." } as const;
    const status = disabled ? "disabled" : before.emailVerified ? "active" : "invited";
    if (before.status === status) return { ok: true } as const;
    if (disabled && before.role === "admin" && activeAdmins.every((id) => id === staffId)) return lastAdmin;
    await tx.update(user).set({ status }).where(eq(user.id, staffId));
    if (disabled) await tx.delete(session).where(eq(session.userId, staffId));
    await writeAudit(tx, {
      actor: { type: "staff", id: actor.id },
      action: disabled ? "staff.disable" : "staff.enable",
      entityType: "staff",
      entityId: staffId,
      before: { status: before.status },
      after: { status },
    });
    return { ok: true } as const;
  });
}
