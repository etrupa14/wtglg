import { describe, expect, it } from "vitest";
import { MY_PLACES, dedupeItems, findPlanWith, mergeServerPlans, myPlacesPlan, parseState, reorder, routePartLabel, sameItem, totalDistanceKm, type State } from "./model";
import type { Plan, PlanItem } from "./types";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const item = (over: Partial<PlanItem> = {}): PlanItem => ({
  placeId: "p1", slug: "cafe", destinationSlug: "siargao", name: "Cafe", category: "food", tone: "blue", lat: 9.8, lng: 126.1, ...over,
});
const plan = (over: Partial<Plan> = {}): Plan => ({
  id: U1, name: "Trip", destinationSlug: "siargao", items: [], createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", ...over,
});
const state = (plans: Plan[], deleted: string[] = []): State => ({ guestId: null, plans, deleted });

describe("sameItem / isInAnyPlan matching", () => {
  it("matches by database id", () => {
    expect(sameItem(item({ placeId: "a" }), item({ placeId: "a", slug: "other" }))).toBe(true);
  });
  it("matches legacy pl_ items by destination and slug", () => {
    const legacy = item({ placeId: "pl_cafe" });
    const db = item({ placeId: "3f2c" });
    expect(sameItem(legacy, db)).toBe(true);
    expect(findPlanWith([plan({ items: [legacy] })], db)?.id).toBe(U1);
  });
  it("does not match the same slug in another destination", () => {
    expect(sameItem(item({ placeId: "a" }), item({ placeId: "b", destinationSlug: "cebu" }))).toBe(false);
  });
  it("dedupes a legacy and a database copy of the same place", () => {
    expect(dedupeItems([item({ placeId: "pl_cafe" }), item({ placeId: "uuid" })])).toHaveLength(1);
  });
});

describe("parseState (v1 -> v2 migration)", () => {
  it("gives short v1 ids a UUID, keeps UUIDs, and collapses duplicate stops", () => {
    let n = 0;
    const newId = () => `00000000-0000-4000-8000-00000000000${++n}`;
    const v1 = { guestId: "g", plans: [
      { id: "ab12cd34", name: "Old", destinationSlug: "siargao", createdAt: "x", updatedAt: "y", items: [item({ placeId: "pl_cafe" }), item({ placeId: "uuid" })] },
      { id: U2, name: "Kept", destinationSlug: "cebu", createdAt: "x", updatedAt: "y", items: [] },
    ] };
    const s = parseState(v1, newId);
    expect(s.plans[0].id).toBe("00000000-0000-4000-8000-000000000001");
    expect(s.plans[0].items).toHaveLength(1);
    expect(s.plans[1].id).toBe(U2);
    expect(s.guestId).toBe("g");
  });
  it("drops malformed plans and items instead of crashing", () => {
    const s = parseState({ plans: [null, { id: 1 }, { id: U1, name: "ok", destinationSlug: "s", items: [{ nope: true }, item()] }] }, () => U2);
    expect(s.plans).toHaveLength(1);
    expect(s.plans[0].items).toHaveLength(1);
  });
  it("treats garbage as empty", () => {
    expect(parseState("junk", () => U1).plans).toEqual([]);
    expect(parseState(null, () => U1).plans).toEqual([]);
  });
});

describe("mergeServerPlans (last write wins per plan)", () => {
  it("takes the server version when it is newer, keeping local tone", () => {
    const local = plan({ name: "Local", items: [item({ placeId: "pl_cafe", tone: "violet" })] });
    const server = plan({ name: "Server", updatedAt: "2026-02-01T00:00:00.000Z", shareToken: "tok", items: [item({ placeId: "uuid", tone: "neutral" })] });
    const [merged] = mergeServerPlans(state([local]), [server]).plans;
    expect(merged.name).toBe("Server");
    expect(merged.items[0]).toMatchObject({ placeId: "uuid", tone: "violet" });
    expect(merged.shareToken).toBe("tok");
  });
  it("keeps the local version when it is newer, but takes the share token", () => {
    const local = plan({ name: "Local", updatedAt: "2026-03-01T00:00:00.000Z" });
    const server = plan({ name: "Server", shareToken: "tok" });
    const [merged] = mergeServerPlans(state([local]), [server]).plans;
    expect(merged).toMatchObject({ name: "Local", shareToken: "tok" });
  });
  it("adds server-only plans (localStorage was cleared) but not ones deleted here", () => {
    const a = plan({ id: U1, updatedAt: "2026-01-02T00:00:00.000Z" });
    const b = plan({ id: U2 });
    expect(mergeServerPlans(state([]), [b, a]).plans.map((p) => p.id)).toEqual([U1, U2]);
    expect(mergeServerPlans(state([], [U2]), [b, a]).plans.map((p) => p.id)).toEqual([U1]);
  });
  it("keeps local-only plans", () => {
    expect(mergeServerPlans(state([plan()]), []).plans).toHaveLength(1);
  });
});

describe("helpers", () => {
  it("reorders and ignores out-of-range moves", () => {
    expect(reorder([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(reorder([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
    expect(reorder([1, 2, 3], 1, 5)).toEqual([1, 2, 3]);
  });
  it("sums straight-line legs", () => {
    expect(totalDistanceKm([])).toBe(0);
    const km = totalDistanceKm([{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }, { lat: 0, lng: 2 }]);
    expect(km).toBeGreaterThan(220);
    expect(km).toBeLessThan(224);
  });
  it("labels route parts with their stops", () => {
    expect(routePartLabel(0, 1, 1)).toBe("Navigate in Google Maps");
    expect(routePartLabel(0, 1, 4)).toBe("Open route in Google Maps");
    expect(routePartLabel(0, 2, 15)).toBe("Open route part 1 of 2 (stops 1–11)");
    expect(routePartLabel(1, 2, 15)).toBe("Open route part 2 of 2 (stops 11–15)");
  });
});

describe("My places: one list across cities", () => {
  it("keeps a plan with no city (destinationSlug '') when reading saved state", () => {
    const s = parseState({ plans: [{ id: U1, name: MY_PLACES, destinationSlug: "", createdAt: "x", updatedAt: "y", items: [item({ destinationSlug: "pasig" }), item({ placeId: "p2", slug: "bar", destinationSlug: "makati" })] }] }, () => U2);
    expect(s.plans).toHaveLength(1);
    expect(s.plans[0].destinationSlug).toBe("");
    expect(s.plans[0].items.map((i) => i.destinationSlug)).toEqual(["pasig", "makati"]);
  });
  it("finds the newest list without a city, never an old city plan", () => {
    const oldCity = plan({ id: U1, destinationSlug: "pasig", updatedAt: "2026-12-01T00:00:00.000Z" });
    const mine = plan({ id: U2, name: MY_PLACES, destinationSlug: "", updatedAt: "2026-11-01T00:00:00.000Z" });
    expect(myPlacesPlan([oldCity, mine])?.id).toBe(U2);
    expect(myPlacesPlan([oldCity])).toBeUndefined();
  });
  it("old one-city plans still parse and match their places", () => {
    const old = plan({ destinationSlug: "pasig", items: [item({ placeId: "pl_cafe", slug: "cafe", destinationSlug: "pasig" })] });
    const s = parseState({ plans: [old] }, () => U2);
    expect(s.plans[0].destinationSlug).toBe("pasig");
    expect(findPlanWith(s.plans, { placeId: "real-id", slug: "cafe", destinationSlug: "pasig" })?.id).toBe(U1);
  });
});
