/**
 * The one place that decides what staff may do. Pure (no DB, no framework) so every call site,
 * server action and test shares the same rules. Load the actor with `requireStaff()` from
 * `@/lib/auth/session`.
 */

export type StaffRole = "admin" | "moderator";
export type StaffStatus = "invited" | "active" | "disabled";

export type StaffActor = {
  id: string;
  role: StaffRole;
  status: StaffStatus;
  /**
   * Destinations this staff member is limited to (rows in staff_scopes).
   * Empty = all destinations, which is the behaviour today.
   */
  scopedDestinationIds: readonly string[];
};

export type Action =
  | "staff.manage"
  | "destination.manage"
  | "category.manage"
  | "place.edit"
  | "place.approve"
  | "photo.approve"
  | "submission.review";

type Rule = { roles: readonly StaffRole[]; scoped: boolean };

const ADMIN: readonly StaffRole[] = ["admin"];
const STAFF: readonly StaffRole[] = ["admin", "moderator"];

const RULES: Record<Action, Rule> = {
  "staff.manage": { roles: ADMIN, scoped: false },
  "destination.manage": { roles: ADMIN, scoped: false },
  "category.manage": { roles: ADMIN, scoped: false },
  "place.edit": { roles: STAFF, scoped: true },
  "place.approve": { roles: STAFF, scoped: true },
  "photo.approve": { roles: STAFF, scoped: true },
  "submission.review": { roles: STAFF, scoped: true },
};

/**
 * Can this staff member perform `action`?
 *
 * - Only `active` staff can do anything (invited and disabled accounts cannot).
 * - Admins are never limited by scopes.
 * - A scoped moderator may act on a destination only if it is in their scope. When the action
 *   targets a specific destination, pass `destinationId`; omitting it answers "can they do this
 *   anywhere at all" (e.g. to show the queue).
 */
export function can(
  staff: StaffActor | null | undefined,
  action: Action,
  target: { destinationId?: string | null } = {},
): boolean {
  if (!staff || staff.status !== "active") return false;
  const rule = RULES[action];
  if (!rule || !rule.roles.includes(staff.role)) return false;
  if (!rule.scoped || staff.role === "admin") return true;
  if (staff.scopedDestinationIds.length === 0) return true;
  if (!target.destinationId) return true;
  return staff.scopedDestinationIds.includes(target.destinationId);
}
