import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { auditLog, categories, user, destinations, guests, photos, placeIdentifiers, placeTags, planItems, places, plans, slugRedirects, tagGroups, tags } from "@/db/schema";

const { revalidateTag } = vi.hoisted(() => ({ revalidateTag: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { db } from "@/db";
import type { StaffActor } from "@/lib/permissions";
import {
  DuplicateIdentifierError,
  InvalidPlaceStateError,
  PlacePermissionError,
  PlaceValidationError,
  approvePlace,
  createPlace,
  findMatches,
  hidePlace,
  TagValidationError,
  listTagGroups,
  mergePlaces,
  placeTagSlugs,
  rejectPlace,
  reopenPlace,
  unhidePlace,
  updatePlace,
} from ".";

const run = randomUUID().slice(0, 8);
const staffId = `staff-test-${run}`;
const staff: StaffActor = { id: staffId, role: "admin", status: "active", scopedDestinationIds: [] };
const staffCreate = { type: "staff" as const, staff };
const approving = { type: "staff" as const, staff, approve: true };
let destinationId: string;
let otherDestinationId: string;
let categoryId: string;
const destinationSlug = `test-dest-${run}`;
const tagParking = `t-parking-${run}`;
const tagQuiet = `t-quiet-${run}`;
const tagSmall = `t-small-${run}`;
const tagBudget = `t-budget-${run}`;
const tagSplurge = `t-splurge-${run}`;
const tagCoffee = `t-coffee-${run}`;
const tagChain = `t-chain-${run}`;
const tagRetired = `t-retired-${run}`;
let otherCategoryId: string;
let thirdCategoryId: string;
const groupIds: string[] = [];

// 0.001 deg of latitude is about 111 m.
const HERE = { lat: 9.7869, lng: 126.1563 };
const base = (name: string, over: Record<string, unknown> = {}) => ({ destinationId, categoryId, name, lat: HERE.lat, lng: HERE.lng, ...over });

const createdPlaceIds = new Set<string>();
async function make(name: string, over: Record<string, unknown> = {}, actor: Parameters<typeof createPlace>[1] = staffCreate) {
  const place = await createPlace(base(name, over), actor);
  createdPlaceIds.add(place.id);
  return place;
}

beforeAll(async () => {
  await db.insert(user).values({ id: staffId, name: "Test Staff", email: `${staffId}@example.test`, status: "active" });
  const [d1, d2] = await db
    .insert(destinations)
    .values([
      { slug: destinationSlug, name: "Test Dest", kind: "area", province: "Test", islandGroup: "Visayas", center: { x: HERE.lng, y: HERE.lat } },
      { slug: `${destinationSlug}-2`, name: "Test Dest 2", kind: "area", province: "Test", islandGroup: "Visayas", center: { x: 120, y: 15 } },
    ])
    .returning();
  destinationId = d1.id;
  otherDestinationId = d2.id;
  [{ id: categoryId }, { id: otherCategoryId }, { id: thirdCategoryId }] = await db
    .insert(categories)
    .values([
      { slug: `test-cat-${run}`, name: "Test", plural: "Tests" },
      { slug: `test-cat2-${run}`, name: "Test 2", plural: "Tests 2" },
      { slug: `test-cat3-${run}`, name: "Test 3", plural: "Tests 3" },
    ])
    .returning({ id: categories.id });
  // Sort orders far above the seeded groups, so these come last.
  const [general, price, coffee, kitchen] = await db
    .insert(tagGroups)
    .values([
      { slug: `t-general-${run}`, label: "T General", sortOrder: 9001 },
      { slug: `t-price-${run}`, label: "T Price", sortOrder: 9002, single: true },
      { slug: `t-coffee-${run}`, label: "T Coffee", sortOrder: 9003, categoryIds: [categoryId] },
      { slug: `t-kitchen-${run}`, label: "T Kitchen", sortOrder: 9004, categoryIds: [otherCategoryId] },
    ])
    .returning();
  groupIds.push(general.id, price.id, coffee.id, kitchen.id);
  await db.insert(tags).values([
    { slug: tagParking, label: "T Parking", groupId: general.id, sortOrder: 1 },
    { slug: tagQuiet, label: "T Quiet", groupId: general.id, sortOrder: 2 },
    { slug: tagSmall, label: "T Small", groupId: general.id, sortOrder: 3 },
    { slug: tagRetired, label: "T Retired", groupId: general.id, sortOrder: 4, active: false },
    { slug: tagBudget, label: "₱ · T Budget", groupId: price.id, sortOrder: 1 },
    { slug: tagSplurge, label: "₱₱₱ · T Splurge", groupId: price.id, sortOrder: 2 },
    { slug: tagCoffee, label: "T Specialty", groupId: coffee.id, sortOrder: 1 },
    { slug: tagChain, label: "T Chain", groupId: coffee.id, alsoInGroupIds: [kitchen.id], sortOrder: 2 },
  ]);
});

beforeEach(() => revalidateTag.mockClear());

afterAll(async () => {
  const ids = [...createdPlaceIds];
  if (ids.length) {
    await db.delete(auditLog).where(inArray(auditLog.entityId, ids));
    await db.delete(places).where(inArray(places.id, ids)); // cascades identifiers, photos, redirects, plan items
  }
  await db.delete(guests).where(eq(guests.id, guestId ?? randomUUID()));
  await db.delete(destinations).where(inArray(destinations.id, [destinationId, otherDestinationId]));
  await db.delete(categories).where(inArray(categories.id, [categoryId, otherCategoryId, thirdCategoryId]));
  await db.delete(tags).where(inArray(tags.groupId, groupIds));
  await db.delete(tagGroups).where(inArray(tagGroups.id, groupIds));
  await db.delete(user).where(eq(user.id, staffId));
});

let guestId: string | undefined;

describe("createPlace", () => {
  it("creates a pending place with normalised fields, identifiers and an audit entry", async () => {
    const p = await make("Café Ñoño & Co", {
      address: "1 Rizal St., Brgy. Uno",
      phone: "0917 123 4567",
      website: "https://www.NonoCafe.ph/menu",
      identifierFields: { facebook: "https://m.facebook.com/NonoCafe?fbclid=1", instagram: "@nono.cafe" },
    }, { type: "guest" });
    expect(p.status).toBe("pending");
    expect(p.publishedAt).toBeNull();
    expect(p.slug).toBe("cafe-nono-and-co");
    expect(p.nameNormalized).toBe("nono");
    expect(p.addressNormalized).toBe("1 rizal street barangay uno");
    expect(p.location).toEqual({ x: HERE.lng, y: HERE.lat });

    const ids = await db.select().from(placeIdentifiers).where(eq(placeIdentifiers.placeId, p.id));
    expect(ids.map((i) => `${i.kind}=${i.valueNormalized}`).sort()).toEqual([
      "facebook_url=facebook.com/nonocafe",
      "instagram_handle=nono.cafe",
      "phone=+639171234567",
      "website_domain=nonocafe.ph",
    ]);
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, p.id));
    expect(audit.map((a) => [a.action, a.actorType])).toEqual([["place.create", "guest"]]);
    expect(revalidateTag).not.toHaveBeenCalled(); // pending places are not public
  });

  it("approves on creation for staff only, sets publishedAt and revalidates", async () => {
    const p = await make("Approved Spot", {}, approving);
    expect(p.status).toBe("approved");
    expect(p.publishedAt).toBeInstanceOf(Date);
    expect(revalidateTag).toHaveBeenCalledWith(`destination:${destinationSlug}`, { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith("places", { expire: 0 });
    await expect(createPlace(base("Sneaky"), { type: "guest", approve: true } as never)).rejects.toBeInstanceOf(PlaceValidationError);
  });

  it("suffixes slugs on collision within a destination, but not across destinations", async () => {
    const a = await make("Same Name");
    const b = await make("Same Name", { lat: HERE.lat + 0.1 });
    const c = await make("Same Name", { destinationId: otherDestinationId, lat: 15, lng: 120 });
    expect([a.slug, b.slug, c.slug]).toEqual(["same-name", "same-name-2", "same-name"]);
  });

  it("does not reuse a slug that redirects to another place", async () => {
    const a = await make("Old Name", {}, approving);
    await updatePlace(a.id, { name: "Brand New" }, staff);
    const again = await make("Old Name", { lat: HERE.lat + 0.2 });
    expect(again.slug).toBe("old-name-2");
  });

  it("rejects an identifier that belongs to another place, naming it", async () => {
    const existing = await make("Owner Place", { identifierFields: { instagram: "@owner_place" } });
    const err = await createPlace(base("Dupe Place", { identifierFields: { instagram: "https://instagram.com/Owner_Place/" } }), staffCreate).catch((e) => e);
    expect(err).toBeInstanceOf(DuplicateIdentifierError);
    expect(err.message).toContain("Owner Place");
    expect(err.existing.id).toBe(existing.id);
    // nothing was written
    expect(await db.select().from(places).where(eq(places.name, "Dupe Place"))).toHaveLength(0);
  });

  it("validates input and rolls back on failure", async () => {
    await expect(createPlace(base("  "),staffCreate)).rejects.toBeInstanceOf(PlaceValidationError);
    await expect(createPlace(base("Bad Lat", { lat: 123 }),staffCreate)).rejects.toBeInstanceOf(PlaceValidationError);
    await expect(createPlace(base("No Dest", { destinationId: randomUUID() }),staffCreate)).rejects.toBeInstanceOf(PlaceValidationError);
  });
});

describe("findMatches", () => {
  it("ranks an identifier hit first, then a same-name neighbour, and excludes merged/rejected places", async () => {
    const byId = await make("Match Alpha", { lat: HERE.lat + 0.3, identifierFields: { facebook: "facebook.com/matchalpha" } });
    const neighbour = await make("Zed Bistro Garden", { lat: HERE.lat + 0.0005 });
    const far = await make("Zed Bistro Garden", { lat: HERE.lat + 0.5 });
    const gone = await make("Zed Bistro Garden", { lat: HERE.lat + 0.0006 });
    await rejectPlace(gone.id, staff);

    const matches = await findMatches({
      name: "Zed Bistro Garden",
      ...HERE,
      destinationId,
      identifierFields: { facebook: "https://web.facebook.com/MatchAlpha/" },
    });
    expect(matches[0].place.id).toBe(byId.id);
    expect(matches[0].score).toBe(1);
    const ids = matches.map((m) => m.place.id);
    expect(ids).toContain(neighbour.id);
    expect(ids).not.toContain(gone.id);
    // far place has the same name, in the same destination: found by name but ranked below the neighbour
    expect(ids.indexOf(neighbour.id)).toBeLessThan(ids.indexOf(far.id) === -1 ? Infinity : ids.indexOf(far.id));
    expect(matches.find((m) => m.place.id === neighbour.id)!.reasons.join()).toMatch(/m away/);
  });

  it("keeps the real duplicates when more than the candidate cap of places are nearby", async () => {
    const dense = { lat: HERE.lat + 1.5, lng: HERE.lng };
    const fillers = await db
      .insert(places)
      .values(
        Array.from({ length: 60 }, (_, i) => ({
          slug: `filler-${run}-${i}`,
          destinationId,
          categoryId,
          name: `Filler ${i}`,
          nameNormalized: `filler ${i}`,
          location: { x: dense.lng, y: dense.lat + i * 0.00005 },
          status: "approved" as const,
        })),
      )
      .returning({ id: places.id });
    fillers.forEach((f) => createdPlaceIds.add(f.id));
    // Inserted last and farther out than every filler, so an unordered LIMIT would drop them.
    const sameName = await make("Zorg Cantina", { lat: dense.lat + 0.004, lng: dense.lng });
    const byId = await make("Unrelated Name", { lat: dense.lat + 0.0042, lng: dense.lng, identifierFields: { facebook: "facebook.com/zorgcantina" } });

    const matches = await findMatches({
      name: "Zorg Cantina",
      ...dense,
      destinationId,
      identifierFields: { facebook: "facebook.com/zorgcantina" },
    });
    expect(matches[0].place.id).toBe(byId.id);
    expect(matches.map((m) => m.place.id)).toContain(sameName.id);
  });

  it("ignores places far away with other names, and can exclude one place", async () => {
    const p = await make("Lonely Lighthouse", { lat: HERE.lat + 0.9 });
    expect((await findMatches({ name: "Completely Else", ...HERE })).map((m) => m.place.id)).not.toContain(p.id);
    const self = await findMatches({ name: "Lonely Lighthouse", lat: p.location.y, lng: p.location.x, excludePlaceId: p.id });
    expect(self.map((m) => m.place.id)).not.toContain(p.id);
  });
});

describe("updatePlace", () => {
  it("a partial update leaves every field it doesn't mention untouched", async () => {
    const p = await make("Keep Fields", { description: "Great view", area: "Cloud 9", address: "Tourism Rd", isHiddenGem: true, isCommunityPick: true });
    const updated = await updatePlace(p.id, { hours: "6am-6pm" }, staff);
    expect(updated).toMatchObject({
      hours: "6am-6pm",
      description: "Great view",
      area: "Cloud 9",
      address: "Tourism Rd",
      isHiddenGem: true,
      isCommunityPick: true,
    });
  });

  it("writes a slug redirect when a published place is renamed, and audits before/after", async () => {
    const p = await make("Before Name", {}, approving);
    revalidateTag.mockClear();
    const updated = await updatePlace(p.id, { name: "After Name", tip: "Bring cash" }, staff);
    expect(updated.slug).toBe("after-name");
    expect(updated.nameNormalized).toBe("after name");
    const [redirect] = await db.select().from(slugRedirects).where(eq(slugRedirects.placeId, p.id));
    expect(redirect).toMatchObject({ destinationId, oldSlug: "before-name" });
    const audit = (await db.select().from(auditLog).where(eq(auditLog.entityId, p.id))).find((a) => a.action === "place.update")!;
    expect(audit.before).toMatchObject({ name: "Before Name", slug: "before-name", tip: null });
    expect(audit.after).toMatchObject({ name: "After Name", slug: "after-name", tip: "Bring cash" });
    expect(revalidateTag).toHaveBeenCalledWith(`destination:${destinationSlug}`, { expire: 0 });
  });

  it("re-slugs an unpublished place without a redirect and renaming back removes the redirect", async () => {
    const pending = await make("Draft Name");
    const renamed = await updatePlace(pending.id, { name: "Draft Better" }, staff);
    expect(renamed.slug).toBe("draft-better");
    expect(await db.select().from(slugRedirects).where(eq(slugRedirects.placeId, pending.id))).toHaveLength(0);

    const live = await make("Round Trip", {}, approving);
    await updatePlace(live.id, { name: "Round Trip Two" }, staff);
    const back = await updatePlace(live.id, { name: "Round Trip" }, staff);
    expect(back.slug).toBe("round-trip");
    expect((await db.select().from(slugRedirects).where(eq(slugRedirects.placeId, live.id))).map((r) => r.oldSlug)).toEqual(["round-trip-two"]);
  });

  it("keeps phone and website identifiers in step and rejects a colliding phone", async () => {
    const a = await make("Phone A", { phone: "0917 000 1111" });
    const b = await make("Phone B", { phone: "0917 000 2222" });
    await updatePlace(a.id, { phone: "0917 000 3333" }, staff);
    const ids = await db.select().from(placeIdentifiers).where(eq(placeIdentifiers.placeId, a.id));
    expect(ids.map((i) => i.valueNormalized)).toEqual(["+639170003333"]);
    await expect(updatePlace(b.id, { phone: "0917 000 3333" }, staff)).rejects.toBeInstanceOf(DuplicateIdentifierError);
  });

  it("refuses to edit merged places and half a coordinate", async () => {
    const a = await make("Edit A");
    const b = await make("Edit B", { lat: HERE.lat + 0.4 });
    await expect(updatePlace(a.id, { lat: 10 }, staff)).rejects.toBeInstanceOf(PlaceValidationError);
    await mergePlaces(a.id, b.id, staff);
    await expect(updatePlace(a.id, { tip: "x" }, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
  });
});

describe("approve / reject", () => {
  it("approves a pending place once, idempotently", async () => {
    const p = await make("To Approve");
    const first = await approvePlace(p.id, staff);
    expect(first.status).toBe("approved");
    expect(first.publishedAt).toBeInstanceOf(Date);
    revalidateTag.mockClear();
    const second = await approvePlace(p.id, staff);
    expect(second.publishedAt).toEqual(first.publishedAt);
    expect(revalidateTag).not.toHaveBeenCalled();
    const audits = (await db.select().from(auditLog).where(eq(auditLog.entityId, p.id))).filter((a) => a.action === "place.approve");
    expect(audits).toHaveLength(1);
  });

  it("approves only pending or hidden places; a rejected one must be re-opened explicitly", async () => {
    const rejected = await make("Was Rejected");
    await rejectPlace(rejected.id, staff);
    await expect(approvePlace(rejected.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
    expect((await db.select().from(places).where(eq(places.id, rejected.id)))[0].status).toBe("rejected");

    const hidden = await make("Was Hidden");
    await db.update(places).set({ status: "hidden" }).where(eq(places.id, hidden.id));
    expect((await approvePlace(hidden.id, staff)).status).toBe("approved");

    const merged = await make("Was Merged");
    const survivor = await make("Survivor One", { lat: HERE.lat + 0.9 });
    await mergePlaces(merged.id, survivor.id, staff);
    await expect(approvePlace(merged.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
  });

  it("rejects only pending places", async () => {
    const p = await make("To Reject");
    expect((await rejectPlace(p.id, staff, "spam")).status).toBe("rejected");
    expect((await rejectPlace(p.id, staff)).status).toBe("rejected");
    const live = await make("Live One", {}, approving);
    await expect(rejectPlace(live.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
  });
});

describe("mergePlaces", () => {
  it("moves photos, identifiers and plan items, redirects the slug and marks the source merged", async () => {
    const source = await make("Dup Source", { identifierFields: { facebook: "facebook.com/dupsource" } }, approving);
    const target = await make("Dup Target", { lat: HERE.lat + 0.001, identifierFields: { instagram: "dup_target" } }, approving);
    const photo = (placeId: string, isCover: boolean, sortOrder: number) => ({
      placeId, storageKey: `k-${randomUUID()}`, status: "approved" as const, isCover, sortOrder, rightsConfirmedAt: new Date(),
    });
    await db.insert(photos).values([photo(target.id, true, 0), photo(source.id, true, 0), photo(source.id, false, 1)]);

    const [guest] = await db.insert(guests).values({}).returning();
    guestId = guest.id;
    const [both, onlySource] = await db
      .insert(plans)
      .values([
        { guestId: guest.id, name: "both", shareToken: `t-${randomUUID()}` },
        { guestId: guest.id, name: "only source", shareToken: `t-${randomUUID()}` },
      ])
      .returning();
    await db.insert(planItems).values([
      { planId: both.id, placeId: source.id, position: 0 },
      { planId: both.id, placeId: target.id, position: 1 },
      { planId: onlySource.id, placeId: source.id, position: 0 },
    ]);
    revalidateTag.mockClear();

    await mergePlaces(source.id, target.id, staff);

    const [mergedSource] = await db.select().from(places).where(eq(places.id, source.id));
    expect(mergedSource).toMatchObject({ status: "merged", mergedIntoId: target.id });

    const targetPhotos = await db.select().from(photos).where(eq(photos.placeId, target.id));
    expect(targetPhotos).toHaveLength(3);
    expect(targetPhotos.filter((p) => p.isCover)).toHaveLength(1); // target kept its cover
    expect(new Set(targetPhotos.map((p) => p.sortOrder)).size).toBe(3);
    expect(await db.select().from(photos).where(eq(photos.placeId, source.id))).toHaveLength(0);

    const ids = await db.select().from(placeIdentifiers).where(eq(placeIdentifiers.placeId, target.id));
    expect(ids.map((i) => i.valueNormalized).sort()).toEqual(["dup_target", "facebook.com/dupsource"]);

    const items = await db.select().from(planItems).where(inArray(planItems.planId, [both.id, onlySource.id]));
    expect(items.map((i) => `${i.planId === both.id ? "both" : "only"}:${i.placeId === target.id ? "target" : "source"}`).sort()).toEqual([
      "both:target",
      "only:target",
    ]);

    const [redirect] = await db.select().from(slugRedirects).where(eq(slugRedirects.oldSlug, source.slug));
    expect(redirect).toMatchObject({ destinationId, placeId: target.id });

    const audit = (await db.select().from(auditLog).where(eq(auditLog.entityId, source.id))).find((a) => a.action === "place.merge")!;
    expect(audit.after).toMatchObject({ status: "merged", mergedIntoId: target.id, moved: { photos: 2, identifiers: 1, planItems: 1 } });
    expect(revalidateTag).toHaveBeenCalledWith(`destination:${destinationSlug}`, { expire: 0 });

    // The merged identifier now names the survivor; merged places are not match candidates.
    await expect(createPlace(base("Again", { identifierFields: { facebook: "facebook.com/dupsource" } }), staffCreate)).rejects.toThrow(/Dup Target/);
    const matches = await findMatches({ name: "Dup Source", lat: source.location.y, lng: source.location.x });
    expect(matches.map((m) => m.place.id)).not.toContain(source.id);
  });

  it("promotes the source cover when the target has none, and refuses invalid merges", async () => {
    const source = await make("Cover Source");
    const target = await make("Cover Target", { lat: HERE.lat + 0.6 });
    await db.insert(photos).values({ placeId: source.id, storageKey: `k-${randomUUID()}`, status: "approved", isCover: true, rightsConfirmedAt: new Date() });
    await mergePlaces(source.id, target.id, staff);
    expect((await db.select().from(photos).where(eq(photos.placeId, target.id)))[0].isCover).toBe(true);

    await expect(mergePlaces(target.id, target.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
    await expect(mergePlaces(source.id, target.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError); // already merged
    const other = await make("Other Target", { lat: HERE.lat + 0.7 });
    await expect(mergePlaces(other.id, source.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError); // into a merged place
  });

  it("refuses to merge a published place into one that is not approved", async () => {
    const source = await make("Live Source", {}, approving);
    const pending = await make("Pending Target", { lat: HERE.lat + 0.95 });
    const hidden = await make("Hidden Target", { lat: HERE.lat + 0.96 });
    await db.update(places).set({ status: "hidden" }).where(eq(places.id, hidden.id));
    await expect(mergePlaces(source.id, pending.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
    await expect(mergePlaces(source.id, hidden.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
    expect((await db.select().from(places).where(eq(places.id, source.id)))[0].status).toBe("approved");

    const live = await make("Live Target", { lat: HERE.lat + 0.97 }, approving);
    await mergePlaces(source.id, live.id, staff);
    expect((await db.select().from(places).where(eq(places.id, source.id)))[0].status).toBe("merged");
  });

  it("repoints earlier merges to the final survivor", async () => {
    const a = await make("Chain A");
    const b = await make("Chain B", { lat: HERE.lat + 0.8 });
    const c = await make("Chain C", { lat: HERE.lat + 0.85 });
    await mergePlaces(a.id, b.id, staff);
    await mergePlaces(b.id, c.id, staff);
    const [aRow] = await db.select().from(places).where(eq(places.id, a.id));
    expect(aRow.mergedIntoId).toBe(c.id);
    const redirects = await db.select().from(slugRedirects).where(eq(slugRedirects.placeId, c.id));
    expect(redirects.map((r) => r.oldSlug).sort()).toEqual(["chain-a", "chain-b"]);
  });
});

describe("hide / unhide / reopen", () => {
  it("hides an approved place, hides idempotently, unhides, and audits each change", async () => {
    const p = await make("Hide Me", {}, approving);
    revalidateTag.mockClear();
    expect((await hidePlace(p.id, staff, "closed for renovation")).status).toBe("hidden");
    expect(revalidateTag).toHaveBeenCalledWith(`destination:${destinationSlug}`, { expire: 0 });
    revalidateTag.mockClear();
    expect((await hidePlace(p.id, staff)).status).toBe("hidden");
    expect(revalidateTag).not.toHaveBeenCalled();
    const back = await unhidePlace(p.id, staff);
    expect(back.status).toBe("approved");
    expect(back.publishedAt).toEqual(p.publishedAt);
    const actions = (await db.select().from(auditLog).where(eq(auditLog.entityId, p.id))).map((a) => a.action).sort();
    expect(actions).toEqual(["place.create", "place.hide", "place.unhide"]);
  });

  it("only hides approved places and only unhides hidden ones", async () => {
    const pending = await make("Pending Hide");
    await expect(hidePlace(pending.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
    await expect(unhidePlace(pending.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
  });

  it("re-opens a rejected place as pending, and nothing else", async () => {
    const p = await make("Reopen Me");
    await rejectPlace(p.id, staff, "unclear");
    expect((await reopenPlace(p.id, staff)).status).toBe("pending");
    expect((await reopenPlace(p.id, staff)).status).toBe("pending");
    const live = await make("Live Reopen", {}, approving);
    await expect(reopenPlace(live.id, staff)).rejects.toBeInstanceOf(InvalidPlaceStateError);
    expect((await db.select().from(auditLog).where(eq(auditLog.entityId, p.id))).some((a) => a.action === "place.reopen")).toBe(true);
  });
});

describe("permissions", () => {
  const moderator = (...scopes: string[]): StaffActor => ({ id: staffId, role: "moderator", status: "active", scopedDestinationIds: scopes });

  it("lets a moderator scoped to the place's destination act, and refuses the other destination", async () => {
    const inScope = moderator(destinationId);
    const p = await make("Scoped Place");
    expect((await updatePlace(p.id, { tip: "ok" }, inScope)).tip).toBe("ok");
    expect((await approvePlace(p.id, inScope)).status).toBe("approved");

    const outside = await make("Other Dest Place", { destinationId: otherDestinationId, lat: 15, lng: 120 });
    await expect(updatePlace(outside.id, { tip: "no" }, inScope)).rejects.toBeInstanceOf(PlacePermissionError);
    await expect(approvePlace(outside.id, inScope)).rejects.toBeInstanceOf(PlacePermissionError);
    await expect(rejectPlace(outside.id, inScope)).rejects.toBeInstanceOf(PlacePermissionError);
    await expect(hidePlace(p.id, moderator(otherDestinationId))).rejects.toBeInstanceOf(PlacePermissionError);
    expect((await db.select().from(places).where(eq(places.id, outside.id)))[0]).toMatchObject({ status: "pending", tip: null });
  });

  it("checks both destinations on merge", async () => {
    const a = await make("Merge Perm A");
    const b = await make("Merge Perm B", { destinationId: otherDestinationId, lat: 15, lng: 120 });
    await expect(mergePlaces(a.id, b.id, moderator(destinationId))).rejects.toBeInstanceOf(PlacePermissionError);
    await expect(mergePlaces(a.id, b.id, moderator(otherDestinationId))).rejects.toBeInstanceOf(PlacePermissionError);
    expect((await db.select().from(places).where(eq(places.id, a.id)))[0].status).toBe("pending");
  });

  it("refuses create and create-and-approve outside scope, and inactive staff", async () => {
    const mod = { type: "staff" as const, staff: moderator(otherDestinationId) };
    await expect(createPlace(base("Nope"), mod)).rejects.toBeInstanceOf(PlacePermissionError);
    await expect(createPlace(base("Nope"), { ...mod, approve: true })).rejects.toBeInstanceOf(PlacePermissionError);
    const disabled = { type: "staff" as const, staff: { ...staff, status: "disabled" as const } };
    await expect(createPlace(base("Nope"), disabled)).rejects.toBeInstanceOf(PlacePermissionError);
    expect(await db.select().from(places).where(eq(places.name, "Nope"))).toHaveLength(0);
  });
});

describe("tags", () => {
  const auditsOf = async (id: string, action: string) => (await db.select().from(auditLog).where(eq(auditLog.entityId, id))).filter((a) => a.action === action);

  it("lists groups in order with their tags, shared tags under every group they show in", async () => {
    const mine = (await listTagGroups(db)).filter((g) => g.slug.endsWith(run));
    expect(mine.map((g) => [g.label, g.tags.map((t) => t.slug)])).toEqual([
      ["T General", [tagParking, tagQuiet, tagSmall, tagRetired]],
      ["T Price", [tagBudget, tagSplurge]],
      ["T Coffee", [tagCoffee, tagChain]],
      ["T Kitchen", [tagChain]],
    ]);
    expect(mine[3].tags[0].home).toBe(false);
    const active = (await listTagGroups(db, { activeOnly: true })).find((g) => g.slug === `t-general-${run}`)!;
    expect(active.tags.map((t) => t.slug)).not.toContain(tagRetired);
  });

  it("creates a place with tags (deduplicated) and records them in the audit entry", async () => {
    const p = await make("Tagged On Create", { tagSlugs: [tagSmall, tagParking, tagSmall] });
    expect(await placeTagSlugs(db, p.id)).toEqual([tagParking, tagSmall]);
    const [audit] = await auditsOf(p.id, "place.create");
    expect((audit.after as { tags: string[] }).tags).toEqual([tagParking, tagSmall].sort());
  });

  it("refuses unknown or malformed tags and saves nothing", async () => {
    await expect(make("Unknown Tag", { tagSlugs: [tagParking, `nope-${run}`] })).rejects.toThrow(TagValidationError);
    await expect(make("Unknown Tag", { tagSlugs: [tagParking, `nope-${run}`] })).rejects.toThrow(/Unknown tag: nope-/);
    await expect(make("Bad Tag", { tagSlugs: [""] })).rejects.toBeInstanceOf(PlaceValidationError);
    expect(await db.select().from(places).where(inArray(places.name, ["Unknown Tag", "Bad Tag"]))).toHaveLength(0);
  });

  it("replaces tags on update, audits before/after, and leaves them alone when not sent", async () => {
    const p = await make("Tagged On Update", { tagSlugs: [tagParking] });
    const updated = await updatePlace(p.id, { tagSlugs: [tagQuiet, tagSmall] }, staff);
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(p.updatedAt.getTime());
    expect(await placeTagSlugs(db, p.id)).toEqual([tagQuiet, tagSmall]);
    const [audit] = await auditsOf(p.id, "place.update");
    expect(audit.before).toEqual({ tags: [tagParking] });
    expect(audit.after).toEqual({ tags: [tagQuiet, tagSmall].sort() });

    await updatePlace(p.id, { tip: "Bring cash" }, staff);
    expect(await placeTagSlugs(db, p.id)).toEqual([tagQuiet, tagSmall]);

    // Same set in another order: no change, no audit entry.
    const before = (await auditsOf(p.id, "place.update")).length;
    await updatePlace(p.id, { tagSlugs: [tagSmall, tagQuiet] }, staff);
    expect(await auditsOf(p.id, "place.update")).toHaveLength(before);

    await updatePlace(p.id, { tagSlugs: [] }, staff);
    expect(await placeTagSlugs(db, p.id)).toEqual([]);
    await expect(updatePlace(p.id, { tagSlugs: [`nope-${run}`] }, staff)).rejects.toBeInstanceOf(PlaceValidationError);
  });

  it("revalidates public data when a published place's tags change", async () => {
    const p = await make("Tagged Live", { lat: 9.61 }, approving);
    revalidateTag.mockClear();
    await updatePlace(p.id, { tagSlugs: [tagParking] }, staff);
    expect(revalidateTag).toHaveBeenCalledWith(`destination:${destinationSlug}`, { expire: 0 });
  });

  it("refuses a tag change outside the staff member's scope", async () => {
    const p = await make("Tag Scope", { lat: 9.62 });
    const moderator: StaffActor = { ...staff, role: "moderator", scopedDestinationIds: [otherDestinationId] };
    await expect(updatePlace(p.id, { tagSlugs: [tagParking] }, moderator)).rejects.toBeInstanceOf(PlacePermissionError);
    expect(await placeTagSlugs(db, p.id)).toEqual([]);
  });

  it("gives the surviving place the duplicate's tags on merge", async () => {
    const source = await make("Tag Merge Source", { lat: 9.63, tagSlugs: [tagParking, tagQuiet] });
    const target = await make("Tag Merge Target", { lat: 9.64, tagSlugs: [tagQuiet, tagSmall] });
    await mergePlaces(source.id, target.id, staff);
    expect(await placeTagSlugs(db, target.id)).toEqual([tagParking, tagQuiet, tagSmall]);
    expect(await db.select().from(placeTags).where(eq(placeTags.placeId, source.id))).toHaveLength(2);
  });

  it("only allows a category's own group for that category; shared tags apply to each of their groups", async () => {
    const cafe = await make("Scoped Cafe", { lat: 9.65, tagSlugs: [tagCoffee, tagChain] });
    expect(await placeTagSlugs(db, cafe.id)).toEqual([tagCoffee, tagChain]);
    const food = await make("Scoped Food", { lat: 9.66, categoryId: otherCategoryId, tagSlugs: [tagChain, tagParking] });
    expect(await placeTagSlugs(db, food.id)).toEqual([tagParking, tagChain]);
    await expect(make("Wrong Scope", { lat: 9.67, categoryId: otherCategoryId, tagSlugs: [tagCoffee] })).rejects.toThrow(/T Specialty doesn't apply/);
    await expect(updatePlace(food.id, { tagSlugs: [tagCoffee] }, staff)).rejects.toBeInstanceOf(TagValidationError);
  });

  it("allows at most one tag of a pick-one group", async () => {
    await expect(make("Two Prices", { lat: 9.68, tagSlugs: [tagBudget, tagSplurge] })).rejects.toThrow(/Pick one t price/);
    const p = await make("One Price", { lat: 9.69, tagSlugs: [tagBudget] });
    await updatePlace(p.id, { tagSlugs: [tagSplurge] }, staff);
    expect(await placeTagSlugs(db, p.id)).toEqual([tagSplurge]);
  });

  it("refuses an inactive tag, but keeps one the place already has", async () => {
    await expect(make("Retired Tag", { lat: 9.7, tagSlugs: [tagRetired] })).rejects.toThrow(/No longer in use: T Retired/);
    const p = await make("Keeps Retired", { lat: 9.71, tagSlugs: [tagParking] });
    await db.insert(placeTags).select(db.select({ placeId: sql<string>`${p.id}::uuid`.as("place_id"), tagId: tags.id }).from(tags).where(eq(tags.slug, tagRetired)));
    // The editor doesn't show it, so it doesn't send it: it stays.
    await updatePlace(p.id, { tagSlugs: [tagQuiet] }, staff);
    expect(await placeTagSlugs(db, p.id)).toEqual([tagQuiet, tagRetired]);
    // Sending it back is fine too.
    await updatePlace(p.id, { tagSlugs: [tagQuiet, tagRetired] }, staff);
    expect(await placeTagSlugs(db, p.id)).toEqual([tagQuiet, tagRetired]);
  });

  it("drops the tags a new category doesn't allow, and audits it", async () => {
    const p = await make("Changes Category", { lat: 9.72, tagSlugs: [tagParking, tagCoffee, tagChain, tagBudget] });
    await updatePlace(p.id, { categoryId: otherCategoryId }, staff);
    expect(await placeTagSlugs(db, p.id)).toEqual([tagParking, tagBudget, tagChain]);
    const audits = await auditsOf(p.id, "place.update");
    expect(audits.at(-1)!.before).toMatchObject({ tags: [tagBudget, tagChain, tagCoffee, tagParking].sort() });
    await updatePlace(p.id, { categoryId: thirdCategoryId }, staff);
    expect(await placeTagSlugs(db, p.id)).toEqual([tagParking, tagBudget]);
  });

  it("on merge, passes only tags that apply to the survivor and keeps its pick-one choice", async () => {
    const source = await make("Merge Scope Source", { lat: 9.73, tagSlugs: [tagCoffee, tagChain, tagSplurge, tagQuiet] });
    const target = await make("Merge Scope Target", { lat: 9.74, categoryId: otherCategoryId, tagSlugs: [tagBudget] });
    await mergePlaces(source.id, target.id, staff);
    expect(await placeTagSlugs(db, target.id)).toEqual([tagQuiet, tagBudget, tagChain]);
  });
});

describe("author verified", () => {
  it("stamps who and when on create, and audits it", async () => {
    const p = await make("Verified On Create", { lat: 9.75, authorVerified: true });
    expect(p.verifiedAt).toBeInstanceOf(Date);
    expect(p.verifiedById).toBe(staffId);
    const [audit] = (await db.select().from(auditLog).where(eq(auditLog.entityId, p.id))).filter((a) => a.action === "place.create");
    expect((audit.after as { verifiedById: string }).verifiedById).toBe(staffId);
  });

  it("only staff can verify on create", async () => {
    await expect(make("Guest Verified", { lat: 9.76, authorVerified: true }, { type: "guest" })).rejects.toBeInstanceOf(PlaceValidationError);
  });

  it("keeps the first date when saved as verified again, clears on false, audits and revalidates", async () => {
    const p = await make("Verify Later", { lat: 9.77 }, approving);
    expect(p.verifiedAt).toBeNull();
    revalidateTag.mockClear();
    const on = await updatePlace(p.id, { authorVerified: true }, staff);
    expect(on.verifiedAt).toBeInstanceOf(Date);
    expect(on.verifiedById).toBe(staffId);
    expect(revalidateTag).toHaveBeenCalledWith(`destination:${destinationSlug}`, { expire: 0 });

    const again = await updatePlace(p.id, { authorVerified: true, tip: "Ask for the window seat" }, staff);
    expect(again.verifiedAt!.getTime()).toBe(on.verifiedAt!.getTime());

    const off = await updatePlace(p.id, { authorVerified: false }, staff);
    expect(off.verifiedAt).toBeNull();
    expect(off.verifiedById).toBeNull();
    const audits = (await db.select().from(auditLog).where(eq(auditLog.entityId, p.id))).filter((a) => a.action === "place.update");
    expect(audits.some((a) => (a.after as Record<string, unknown>).verifiedAt === null && (a.before as Record<string, unknown>).verifiedById === staffId)).toBe(true);
  });

  it("refuses verification outside the staff member's scope", async () => {
    const p = await make("Verify Scope", { lat: 9.78 });
    const moderator: StaffActor = { ...staff, role: "moderator", scopedDestinationIds: [otherDestinationId] };
    await expect(updatePlace(p.id, { authorVerified: true }, moderator)).rejects.toBeInstanceOf(PlacePermissionError);
  });
});
