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
  /** Add, rename, alias and merge a city's neighbourhoods (Places → Neighbourhoods, and "add new" in the place editor). */
  | "neighbourhood.manage"
  | "photo.approve"
  | "submission.review"
  | "import.create";

type Rule = { roles: readonly StaffRole[]; scoped: boolean };

const ADMIN: readonly StaffRole[] = ["admin"];
const STAFF: readonly StaffRole[] = ["admin", "moderator"];

const RULES: Record<Action, Rule> = {
  "staff.manage": { roles: ADMIN, scoped: false },
  "destination.manage": { roles: ADMIN, scoped: false },
  "category.manage": { roles: ADMIN, scoped: false },
  "place.edit": { roles: STAFF, scoped: true },
  "place.approve": { roles: STAFF, scoped: true },
  "neighbourhood.manage": { roles: STAFF, scoped: true },
  "photo.approve": { roles: STAFF, scoped: true },
  "submission.review": { roles: STAFF, scoped: true },
  "import.create": { roles: STAFF, scoped: true },
};

/**
 * Can this staff member perform `action`?
 *
 * - Only `active` staff can do anything (invited and disabled accounts cannot).
 * - Admins are never limited by scopes; moderators with no scope rows aren't either.
 * - A scoped moderator may act on a destination only if it is in their scope. Targeted actions
 *   fail closed: pass the `destinationId` of what is being touched; without one a scoped moderator
 *   is denied. To ask "can they do this somewhere at all" (menus, list pages), use `canAnywhere`.
 */
export function can(
  staff: StaffActor | null | undefined,
  action: Action,
  target: { destinationId?: string | null } = {},
): boolean {
  if (!canAnywhere(staff, action)) return false;
  if (!RULES[action].scoped || staff!.role === "admin" || staff!.scopedDestinationIds.length === 0) return true;
  if (!target.destinationId) return false;
  return staff!.scopedDestinationIds.includes(target.destinationId);
}

/**
 * Is `action` available to this staff member for at least one destination? For navigation and for
 * listing pages, which then filter their rows by scope. Never use it to authorise a change to a
 * specific record: use `can` with that record's `destinationId`.
 */
export function canAnywhere(staff: StaffActor | null | undefined, action: Action): boolean {
  if (!staff || staff.status !== "active") return false;
  const rule = RULES[action];
  return !!rule && rule.roles.includes(staff.role);
}
