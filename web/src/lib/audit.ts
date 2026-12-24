import "server-only";
import { auditLog } from "@/db/schema";

type Executor = { insert: typeof import("@/db").db.insert };

export type AuditEntry = {
  actor: { type: "staff" | "guest" | "system"; id?: string | null };
  action: string; // e.g. "place.create", "place.merge", "staff.invite"
  entityType: string; // e.g. "place", "photo", "staff"
  entityId: string;
  before?: unknown;
  after?: unknown;
};

/** Record who changed what. Pass the transaction (`tx`) when the change runs inside one. */
export async function writeAudit(executor: Executor, entry: AuditEntry) {
  await executor.insert(auditLog).values({
    actorType: entry.actor.type,
    actorId: entry.actor.id ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}
