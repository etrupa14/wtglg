import { describe, expect, it } from "vitest";
import { can, canAnywhere, canEditPlace, canViewPlace, type Action, type StaffActor } from "./permissions";

const staff = (over: Partial<StaffActor> = {}): StaffActor => ({
  id: "s1",
  role: "moderator",
  status: "active",
  scopedDestinationIds: [],
  ...over,
});
const admin = (over: Partial<StaffActor> = {}) => staff({ role: "admin", ...over });

const ADMIN_ONLY: Action[] = ["staff.manage", "destination.manage", "category.manage"];
const SHARED: Action[] = ["place.edit", "place.approve", "photo.approve", "submission.review", "import.create"];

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

    it("fails closed for a scoped moderator when the target destination is missing", () => {
      const m = staff({ scopedDestinationIds: ["d1"] });
      for (const a of SHARED) {
        expect(can(m, a)).toBe(false);
        expect(can(m, a, {})).toBe(false);
        expect(can(m, a, { destinationId: null })).toBe(false);
        expect(can(m, a, { destinationId: undefined })).toBe(false);
        expect(can(m, a, { destinationId: "" })).toBe(false);
      }
    });

    it("keeps unscoped moderators and admins working without a destination", () => {
      for (const a of SHARED) {
        expect(can(staff(), a, { destinationId: null })).toBe(true);
        expect(can(admin({ scopedDestinationIds: ["d1"] }), a)).toBe(true);
      }
    });

    it("canAnywhere answers the general question for listings and menus", () => {
      const m = staff({ scopedDestinationIds: ["d1"] });
      for (const a of SHARED) expect(canAnywhere(m, a)).toBe(true);
      for (const a of ADMIN_ONLY) expect(canAnywhere(m, a)).toBe(false);
      for (const a of [...ADMIN_ONLY, ...SHARED]) expect(canAnywhere(admin(), a)).toBe(true);
      expect(canAnywhere(null, "place.edit")).toBe(false);
      expect(canAnywhere(staff({ status: "disabled" }), "place.edit")).toBe(false);
      expect(canAnywhere(admin({ status: "invited" }), "staff.manage")).toBe(false);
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

describe("collaborators", () => {
  const c = staff({ role: "collaborator" });
  const place = (over = {}) => ({ destinationId: "d1", status: "pending", createdById: "s1", ...over });

  it("may add places and nothing else", () => {
    expect(can(c, "place.contribute", { destinationId: "d1" })).toBe(true);
    for (const a of [...ADMIN_ONLY, ...SHARED, "neighbourhood.manage" as const]) expect(can(c, a, { destinationId: "d1" })).toBe(false);
  });

  it("may change only their own place, only while it waits, and still look at it after", () => {
    expect(canEditPlace(c, place())).toBe(true);
    for (const status of ["approved", "rejected", "hidden", "merged"]) {
      expect(canEditPlace(c, place({ status }))).toBe(false);
      expect(canViewPlace(c, place({ status }))).toBe(true);
    }
    for (const createdById of ["s2", null]) {
      expect(canEditPlace(c, place({ createdById }))).toBe(false);
      expect(canViewPlace(c, place({ createdById }))).toBe(false);
    }
    expect(canEditPlace(staff({ role: "collaborator", status: "disabled" }), place())).toBe(false);
    expect(canEditPlace(staff({ role: "collaborator", scopedDestinationIds: ["d2"] }), place())).toBe(false);
  });

  it("changes nothing for moderators", () => {
    expect(canEditPlace(staff(), place({ status: "approved", createdById: "s2" }))).toBe(true);
  });
});
