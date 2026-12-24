import { describe, expect, it } from "vitest";
import { can, type Action, type StaffActor } from "./permissions";

const staff = (over: Partial<StaffActor> = {}): StaffActor => ({
  id: "s1",
  role: "moderator",
  status: "active",
  scopedDestinationIds: [],
  ...over,
});
const admin = (over: Partial<StaffActor> = {}) => staff({ role: "admin", ...over });

const ADMIN_ONLY: Action[] = ["staff.manage", "destination.manage", "category.manage"];
const SHARED: Action[] = ["place.edit", "place.approve", "photo.approve", "submission.review"];

describe("can()", () => {
  it("denies when signed out", () => {
    for (const a of [...ADMIN_ONLY, ...SHARED]) {
      expect(can(null, a)).toBe(false);
      expect(can(undefined, a)).toBe(false);
    }
  });

  it("lets admins do everything", () => {
    for (const a of [...ADMIN_ONLY, ...SHARED]) expect(can(admin(), a)).toBe(true);
  });

  it("keeps configuration admin-only", () => {
    for (const a of ADMIN_ONLY) expect(can(staff(), a)).toBe(false);
  });

  it("lets moderators review and edit content", () => {
    for (const a of SHARED) expect(can(staff(), a)).toBe(true);
  });

  it("denies invited and disabled staff, even admins", () => {
    for (const status of ["invited", "disabled"] as const) {
      for (const a of [...ADMIN_ONLY, ...SHARED]) {
        expect(can(admin({ status }), a)).toBe(false);
        expect(can(staff({ status }), a)).toBe(false);
      }
    }
  });

  describe("destination scopes", () => {
    it("treats no scope rows as all destinations", () => {
      for (const a of SHARED) expect(can(staff(), a, { destinationId: "d1" })).toBe(true);
    });

    it("limits a scoped moderator to their destinations", () => {
      const m = staff({ scopedDestinationIds: ["d1", "d2"] });
      for (const a of SHARED) {
        expect(can(m, a, { destinationId: "d1" })).toBe(true);
        expect(can(m, a, { destinationId: "d2" })).toBe(true);
        expect(can(m, a, { destinationId: "d3" })).toBe(false);
      }
    });

    it("answers the general question when no destination is given", () => {
      expect(can(staff({ scopedDestinationIds: ["d1"] }), "submission.review")).toBe(true);
      expect(can(staff({ scopedDestinationIds: ["d1"] }), "place.edit", { destinationId: null })).toBe(true);
    });

    it("does not limit admins, even with scope rows", () => {
      expect(can(admin({ scopedDestinationIds: ["d1"] }), "place.edit", { destinationId: "d9" })).toBe(true);
    });

    it("never grants admin-only actions through scopes", () => {
      const m = staff({ scopedDestinationIds: ["d1"] });
      for (const a of ADMIN_ONLY) expect(can(m, a, { destinationId: "d1" })).toBe(false);
    });
  });
});
