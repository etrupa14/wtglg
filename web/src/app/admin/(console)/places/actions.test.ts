import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { auditLog, categories, destinations, placeTags, places, tagGroups, tags, user } from "@/db/schema";
import type { Staff } from "@/lib/auth/session";

const { revalidatePath, revalidateTag, current, fetchPageMock } = vi.hoisted(() => ({
  fetchPageMock: vi.fn(async (): Promise<unknown> => ({ ok: false, code: "not_configured" })),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  current: { staff: null as unknown },
}));
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag, cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
// Never call Google from tests: short links "expand" to a fixed place link.
vi.mock("@/lib/maps-links", async (orig) => ({
  ...(await orig<typeof import("@/lib/maps-links")>()),
  expandMapsLink: vi.fn(async (raw: string) =>
    raw.includes("maps.app.goo.gl/short") ? "https://www.google.com/maps/place/Yohannes+Cafe/@14.6091,121.0223,17z/data=!3m1" : raw,
  ),
}));
// Never call Meta from tests: behave as if the app isn't set up.
vi.mock("@/lib/imports/facebook", async (orig) => ({ ...(await orig<typeof import("@/lib/imports/facebook")>()), fetchPage: fetchPageMock }));
vi.mock("@/lib/auth/session", async () => {
  const { can, canAnywhere } = await import("@/lib/permissions");
  const get = () => current.staff as Staff;
  return {
    requireStaff: async () => get(),
    requireCan: async (action: Parameters<typeof can>[1], target: Parameters<typeof can>[2]) => {
      if (!can(get(), action, target)) throw new Error("NEXT_NOT_FOUND");
      return get();
    },
    requireCanAnywhere: async (action: Parameters<typeof can>[1]) => {
      if (!canAnywhere(get(), action)) throw new Error("NEXT_NOT_FOUND");
      return get();
    },
  };
});

import { db } from "@/db";
import { checkFacebookPage, startAddPlace } from "./add-actions";
import { readMapsLink } from "./location-actions";
import { refetchFromFacebook } from "./refetch-actions";
import { checkDuplicates, createPlaceAction, mergePlaceAction, placeStatusAction, searchMergeTargets, updatePlaceAction } from "./actions";

const run = randomUUID().slice(0, 8);
const staffId = `staff-act-${run}`;
let destA: string;
let destB: string;
let categoryId: string;
const made = new Set<string>();
const tagA = `act-tag-a-${run}`;
const tagB = `act-tag-b-${run}`;
const tagScoped = `act-tag-scoped-${run}`;
const tagP1 = `act-tag-p1-${run}`;
const tagP2 = `act-tag-p2-${run}`;
let otherCategoryId: string;
const groupIds: string[] = [];
const tagsOf = async (placeId: string) =>
  (await db.select({ slug: tags.slug }).from(placeTags).innerJoin(tags, eq(tags.id, placeTags.tagId)).where(eq(placeTags.placeId, placeId))).map((r) => r.slug).sort();

const setStaff = (role: "admin" | "moderator", scopes: string[] = []) => {
  current.staff = { id: staffId, name: "T", email: "t@example.test", role, status: "active", scopedDestinationIds: scopes } satisfies Staff;
};
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
const placeForm = (dest: string, name: string, over: Record<string, string> = {}) =>
  form({ destinationId: dest, categoryId, name, lat: "9.7869", lng: "126.1563", ...over });
/** Runs an action that ends in redirect(); returns where it went. */
async function redirected(p: Promise<unknown>): Promise<string> {
  const err = await p.then(() => null, (e) => e);
  expect(err?.message).toBe("NEXT_REDIRECT");
  return err.to as string;
}
/** Staff place URLs are /admin/places/<city>/<slug>; look the id up from the slugs. */
async function idFrom(to: string): Promise<string> {
  const [, , , city, slug] = to.split("?")[0].split("/");
  const [row] = await db.select({ id: places.id }).from(places).innerJoin(destinations, eq(destinations.id, places.destinationId)).where(and(eq(destinations.slug, city), eq(places.slug, slug)));
  return row.id;
}

beforeAll(async () => {
  await db.insert(user).values({ id: staffId, name: "Act Staff", email: `${staffId}@example.test`, status: "active" });
  const [a, b] = await db
    .insert(destinations)
    .values([
      { slug: `act-a-${run}`, name: "Act A", kind: "area", province: "T", islandGroup: "Visayas", center: { x: 126.15, y: 9.78 } },
      { slug: `act-b-${run}`, name: "Act B", kind: "area", province: "T", islandGroup: "Visayas", center: { x: 120, y: 15 } },
    ])
    .returning();
  destA = a.id;
  destB = b.id;
  [{ id: categoryId }, { id: otherCategoryId }] = await db
    .insert(categories)
    .values([
      { slug: `act-cat-${run}`, name: "Act", plural: "Acts" },
      { slug: `act-cat2-${run}`, name: "Act 2", plural: "Acts 2" },
    ])
    .returning({ id: categories.id });
  const [general, scoped, price] = await db
    .insert(tagGroups)
    .values([
      { slug: `act-general-${run}`, label: "Test", sortOrder: 9100 },
      { slug: `act-scoped-${run}`, label: "Test scoped", sortOrder: 9101, categoryIds: [otherCategoryId] },
      { slug: `act-price-${run}`, label: "Test price", sortOrder: 9102, single: true },
    ])
    .returning();
  groupIds.push(general.id, scoped.id, price.id);
  await db.insert(tags).values([
    { slug: tagA, label: "Act A tag", groupId: general.id },
    { slug: tagB, label: "Act B tag", groupId: general.id, sortOrder: 1 },
    { slug: tagScoped, label: "Act scoped", groupId: scoped.id },
    { slug: tagP1, label: "Act P1", groupId: price.id },
    { slug: tagP2, label: "Act P2", groupId: price.id, sortOrder: 1 },
  ]);
});
beforeEach(() => setStaff("admin"));
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  const ids = [...made];
  if (ids.length) {
    await db.delete(auditLog).where(inArray(auditLog.entityId, ids));
    await db.delete(places).where(inArray(places.id, ids));
  }
  await db.delete(destinations).where(inArray(destinations.id, [destA, destB]));
  await db.delete(categories).where(inArray(categories.id, [categoryId, otherCategoryId]));
  await db.delete(tags).where(inArray(tags.groupId, groupIds));
  await db.delete(tagGroups).where(inArray(tagGroups.id, groupIds));
  await db.delete(user).where(eq(user.id, staffId));
});

async function create(dest: string, name: string, over: Record<string, string> = {}) {
  const to = await redirected(createPlaceAction({}, placeForm(dest, name, over)));
  const id = await idFrom(to);
  made.add(id);
  return { id, to };
}

describe("createPlaceAction", () => {
  it("saves as pending and goes to the detail page; approve intent publishes", async () => {
    const pending = await create(destA, "Action Pending", { intent: "pending" });
    expect(pending.to).toMatch(/\?saved=created$/);
    expect((await db.select().from(places).where(eq(places.id, pending.id)))[0].status).toBe("pending");
    const live = await create(destA, "Action Live", { intent: "approve", lat: "9.9" });
    expect((await db.select().from(places).where(eq(places.id, live.id)))[0].status).toBe("approved");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/places");
  });

  it("takes the single Location box (pair or Google Maps link) and keeps the Facebook page as an identifier", async () => {
    const fb = `https://www.facebook.com/loc-${run}`;
    const { id } = await create(destA, "Location Box", { lat: "", lng: "", location: "https://www.google.com/maps/place/X/@9.6,126.6,17z", facebook: fb, sourceUrl: fb });
    expect((await db.select().from(places).where(eq(places.id, id)))[0].location).toEqual({ x: 126.6, y: 9.6 });
    const found = await startAddPlace(`m.facebook.com/loc-${run}/`);
    expect(found).toMatchObject({ status: "exists", id, name: "Location Box", canOpen: true });
  });

  it("shows a bad Location under the Location box, not under hidden latitude/longitude", async () => {
    const r = await createPlaceAction({}, placeForm(destA, "Bad Location", { lat: "", lng: "", location: "somewhere nice" }));
    expect(r.fieldErrors?.location).toMatch(/Google Maps/);
    expect(r.fieldErrors?.lat).toBeUndefined();
  });

  it("accepts a pasted 'lat, lng' pair", async () => {
    const { id } = await create(destA, "Pasted Pair", { lat: "9.5, 126.5", lng: "" });
    expect((await db.select().from(places).where(eq(places.id, id)))[0].location).toEqual({ x: 126.5, y: 9.5 });
  });

  it("returns field errors and keeps the values for invalid input", async () => {
    const r = await createPlaceAction({}, placeForm(destA, " ", { lat: "x" }));
    expect(r.fieldErrors).toMatchObject({ name: expect.any(String), lat: expect.any(String) });
    expect(r.values?.lat).toBe("x");
  });

  it("names the existing place when an identifier is taken, on the right field", async () => {
    await create(destA, "Owner Of Phone", { phone: "0917 555 0001", lat: "9.1" });
    const r = await createPlaceAction({}, placeForm(destA, "Second Try", { phone: "0917 555 0001", lat: "9.2" }));
    expect(r.error).toContain("Owner Of Phone");
    expect(r.fieldErrors?.phone).toContain("Owner Of Phone");
  });

  it("refuses a destination outside a scoped moderator's scope", async () => {
    setStaff("moderator", [destA]);
    await expect(createPlaceAction({}, placeForm(destB, "Out Of Scope"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await db.select().from(places).where(eq(places.name, "Out Of Scope"))).toHaveLength(0);
    setStaff("moderator", [destA]);
    expect((await create(destA, "In Scope", { lat: "9.3" })).id).toBeTruthy();
  });
});

describe("place form: tags and the Facebook link", () => {
  it("saves the picked tags, replaces them on edit, and leaves them alone when the field isn't sent", async () => {
    const { id } = await create(destA, "Tagged Place", { lat: "9.31", tags: `${tagB},${tagA},${tagA}` });
    expect(await tagsOf(id)).toEqual([tagA, tagB]);
    const edit = (o: Record<string, string>) => updatePlaceAction({}, form({ id, categoryId, name: "Tagged Place", lat: "9.31", lng: "126.1563", ...o }));
    await redirected(edit({ tags: tagB }));
    expect(await tagsOf(id)).toEqual([tagB]);
    await redirected(edit({ tip: "No tags field" }));
    expect(await tagsOf(id)).toEqual([tagB]);
    await redirected(edit({ tags: "" }));
    expect(await tagsOf(id)).toEqual([]);
  });

  it("shows an unknown tag under Tags and saves nothing", async () => {
    const r = await createPlaceAction({}, placeForm(destA, "Unknown Tag Place", { lat: "9.32", tags: `${tagA},no-such-tag-${run}` }));
    expect(r.fieldErrors?.tags).toMatch(/Unknown tag/);
    expect(await db.select().from(places).where(eq(places.name, "Unknown Tag Place"))).toHaveLength(0);
    expect((await createPlaceAction({}, placeForm(destA, "Bad Tag Format", { tags: "Not A Slug!" }))).fieldErrors?.tags).toBeTruthy();
  });

  it("shows a tag the category doesn't have, or two picks in a pick-one group, under Tags", async () => {
    const wrong = await createPlaceAction({}, placeForm(destA, "Scoped Tag Place", { lat: "9.321", tags: tagScoped }));
    expect(wrong.error).toBe("Check the tags.");
    expect(wrong.fieldErrors?.tags).toMatch(/doesn't apply/);
    const two = await createPlaceAction({}, placeForm(destA, "Two Picks Place", { lat: "9.322", tags: `${tagP1},${tagP2}` }));
    expect(two.fieldErrors?.tags).toMatch(/Pick one/);
    expect(await db.select().from(places).where(inArray(places.name, ["Scoped Tag Place", "Two Picks Place"]))).toHaveLength(0);
  });

  it("refuses a Facebook link that isn't a business page, under the Facebook field", async () => {
    const r = await createPlaceAction({}, placeForm(destA, "Bad Page Link", { lat: "9.33", facebook: "https://www.facebook.com/groups/12345/" }));
    expect(r.fieldErrors?.facebook).toMatch(/Facebook page link/);
    expect(await db.select().from(places).where(eq(places.name, "Bad Page Link"))).toHaveLength(0);
  });
});

describe("checkFacebookPage (add form, on blur)", () => {
  it("says invalid, already added (with a link), or new; never fetches", async () => {
    fetchPageMock.mockClear();
    expect(await checkFacebookPage("https://www.facebook.com/groups/1/")).toMatchObject({ status: "invalid" });
    const fb = `https://www.facebook.com/blur-${run}`;
    const { id } = await create(destA, "Blur Owner", { lat: "9.34", facebook: fb });
    expect(await checkFacebookPage(`facebook.com/blur-${run}`)).toEqual({ status: "exists", id, name: "Blur Owner", canOpen: true });
    expect(await checkFacebookPage(`https://fb.com/blur-new-${run}`)).toEqual({ status: "new", pageUrl: `https://facebook.com/blur-new-${run}` });
    setStaff("moderator", [destB]);
    expect(await checkFacebookPage(`facebook.com/blur-${run}`)).toMatchObject({ status: "exists", canOpen: false });
    expect(fetchPageMock).not.toHaveBeenCalled();
  });
});

describe("readMapsLink (Location box)", () => {
  it("reads the pin and the place name, expanding short links on the server", async () => {
    expect(await readMapsLink("https://www.google.com/maps/place/Bahay+Kape/@9.7869,126.1563,17z")).toEqual({ ok: true, lat: 9.7869, lng: 126.1563, name: "Bahay Kape" });
    expect(await readMapsLink("https://maps.app.goo.gl/short123")).toEqual({ ok: true, lat: 14.6091, lng: 121.0223, name: "Yohannes Cafe" });
    expect(await readMapsLink("https://www.google.com/maps/@9.7,126.1,15z")).toEqual({ ok: true, lat: 9.7, lng: 126.1, name: null });
    expect(await readMapsLink("")).toEqual({ ok: false });
  });
});

describe("checkDuplicates", () => {
  it("returns candidates with reasons and flags identifier collisions", async () => {
    const owner = await create(destA, "Dup Cafe Check", { phone: "0917 555 0002", lat: "9.4" });
    const r = await checkDuplicates({ name: "Dup Cafe Check", lat: 9.4, lng: 126.1563, destinationId: destA, phone: "0917 555 0002" });
    expect(r.ok && r.matches[0]).toMatchObject({ id: owner.id, sameIdentifier: true, canOpen: true, destinationName: "Act A" });
    expect(await checkDuplicates({ name: "x", lat: 1, lng: 1 })).toEqual({ ok: false });
  });
});

describe("updatePlaceAction and status actions", () => {
  it("edits, rejects a bad edit, and refuses another destination", async () => {
    const { id } = await create(destA, "Edit Me", { lat: "9.45" });
    const edit = (o: Record<string, string>) => updatePlaceAction({}, form({ id, categoryId, name: "Edit Me", lat: "9.45", lng: "126.1563", ...o }));
    expect(await redirected(edit({ tip: "Cash only" }))).toBe(`/admin/places/act-a-${run}/edit-me?saved=saved`);
    expect((await db.select().from(places).where(eq(places.id, id)))[0].tip).toBe("Cash only");
    expect((await edit({ lat: "999" })).fieldErrors?.lat).toBeTruthy();
    setStaff("moderator", [destB]);
    await expect(edit({ tip: "hack" })).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await db.select().from(places).where(eq(places.id, id)))[0].tip).toBe("Cash only");
  });

  it("walks pending -> rejected (note required) -> pending -> approved -> hidden -> approved", async () => {
    const { id } = await create(destA, "Status Walk", { lat: "9.46" });
    const act = (intent: string, note = "") => placeStatusAction({}, form({ id, intent, note }));
    expect((await act("reject")).fieldErrors?.note).toBeTruthy();
    await redirected(act("reject", "not a real place"));
    await redirected(act("reopen"));
    await redirected(act("approve"));
    await redirected(act("hide", "closed"));
    expect((await db.select().from(places).where(eq(places.id, id)))[0].status).toBe("hidden");
    await redirected(act("unhide"));
    expect((await db.select().from(places).where(eq(places.id, id)))[0].status).toBe("approved");
    const r = await act("reject", "too late");
    expect(r.error).toMatch(/pending/);
    expect((await act("explode")).fieldErrors).toBeDefined();
  });

  it("denies status changes to a moderator scoped elsewhere", async () => {
    const { id } = await create(destA, "Scoped Status", { lat: "9.47" });
    setStaff("moderator", [destB]);
    await expect(placeStatusAction({}, form({ id, intent: "approve" }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await db.select().from(places).where(eq(places.id, id)))[0].status).toBe("pending");
  });
});

describe("merge", () => {
  it("merges, redirecting to the survivor; checks both destinations", async () => {
    const a = await create(destA, "Merge Src", { lat: "9.48" });
    const b = await create(destA, "Merge Dst", { lat: "9.49" });
    const c = await create(destB, "Merge Other Dest", { lat: "15.1", lng: "120.1" });
    setStaff("moderator", [destA]);
    await expect(mergePlaceAction({}, form({ id: a.id, targetId: c.id }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await mergePlaceAction({}, form({ id: a.id, targetId: "nope" }))).fieldErrors?.targetId).toBeTruthy();
    expect(await redirected(mergePlaceAction({}, form({ id: a.id, targetId: b.id })))).toBe(`/admin/places/act-a-${run}/merge-dst?saved=merged`);
    expect((await db.select().from(places).where(eq(places.id, a.id)))[0]).toMatchObject({ status: "merged", mergedIntoId: b.id });
  });

  it("searches only places the staff member can act on, excluding self, merged and rejected", async () => {
    const a = await create(destA, "Findable Alpha", { lat: "9.51" });
    await create(destB, "Findable Beta", { lat: "15.2", lng: "120.2" });
    const gone = await create(destA, "Findable Gone", { lat: "9.52" });
    await placeStatusAction({}, form({ id: gone.id, intent: "reject", note: "x" })).catch(() => undefined);
    setStaff("moderator", [destA]);
    expect((await searchMergeTargets("findable", "00000000-0000-4000-8000-000000000000")).map((r) => r.name)).toEqual(["Findable Alpha"]);
    expect(await searchMergeTargets("findable", a.id)).toEqual([]);
    expect(await searchMergeTargets("f", a.id)).toEqual([]);
    setStaff("admin");
    expect((await searchMergeTargets("findable%", a.id))).toEqual([]); // LIKE wildcards are literal
  });
});

describe("startAddPlace (step 1 of adding)", () => {
  it("refuses links that are not a business Page, with one friendly message", async () => {
    for (const link of ["https://www.facebook.com/groups/12345/", "https://www.facebook.com/somecafe/posts/123", "https://www.facebook.com/people/Some-One/100012345678/"]) {
      expect(await startAddPlace(link)).toEqual({ status: "invalid", message: "Paste the business's Facebook page link (not a post or group)." });
    }
    expect(await startAddPlace("https://example.com/page")).toMatchObject({ status: "invalid", message: expect.stringMatching(/isn't a Facebook link/) });
    expect(await startAddPlace("")).toMatchObject({ status: "invalid" });
  });

  it("doesn't call Facebook unless FACEBOOK_FETCH_ENABLED is true", async () => {
    fetchPageMock.mockClear();
    expect(await startAddPlace(`https://fb.com/flag-off-${run}`)).toMatchObject({ status: "ready", fetched: false });
    expect(fetchPageMock).not.toHaveBeenCalled();
    vi.stubEnv("FACEBOOK_FETCH_ENABLED", "true");
    expect(await startAddPlace(`https://fb.com/flag-on-${run}`)).toMatchObject({ status: "ready", fetched: false });
    expect(fetchPageMock).toHaveBeenCalledTimes(1);
  });

  it("is ready with an empty prefill when the page is new and Facebook isn't set up", async () => {
    const r = await startAddPlace(`https://fb.com/brand-new-${run}`);
    expect(r).toMatchObject({ status: "ready", pageUrl: `https://facebook.com/brand-new-${run}`, fetched: false, prefill: { values: {}, fromFacebook: [] } });
  });

  it("works for a moderator scoped to a city", async () => {
    setStaff("moderator", [destB]);
    expect((await startAddPlace(`https://fb.com/scoped-${run}`)).status).toBe("ready");
  });
});

describe("refetchFromFacebook (place edit)", () => {
  const page = (over: Record<string, string> = {}) => ({
    ok: true as const,
    page: { name: "Refetched Cafe", description: "New about text", address: "1 New St", pin: "9.8, 126.2", phone: "+63 917 000 0000", website: "https://refetched.example", hours: "Daily 7am-9pm", facebook: "", categoryHint: "Cafe", ...over },
  });

  beforeEach(() => vi.stubEnv("FACEBOOK_FETCH_ENABLED", "true"));

  it("is off unless FACEBOOK_FETCH_ENABLED is true", async () => {
    vi.stubEnv("FACEBOOK_FETCH_ENABLED", "");
    const fb = `https://www.facebook.com/refetch-off-${run}`;
    const { id } = await create(destA, "Refetch Off", { facebook: fb });
    fetchPageMock.mockClear();
    expect(await refetchFromFacebook(id)).toEqual({ ok: false, message: expect.stringMatching(/turned off/) });
    expect(fetchPageMock).not.toHaveBeenCalled();
  });

  it("returns the page's current details for the form and saves nothing", async () => {
    const fb = `https://www.facebook.com/refetch-${run}`;
    const { id } = await create(destA, "Refetch Me", { facebook: fb, sourceUrl: fb });
    fetchPageMock.mockResolvedValueOnce(page());
    const r = await refetchFromFacebook(id);
    expect(r).toMatchObject({ ok: true, prefill: { values: { name: "Refetched Cafe", hours: "Daily 7am-9pm", location: "9.8, 126.2" } } });
    expect(fetchPageMock).toHaveBeenLastCalledWith({ ref: `refetch-${run}`, pageUrl: `https://facebook.com/refetch-${run}` });
    expect((await db.select().from(places).where(eq(places.id, id)))[0].name).toBe("Refetch Me");
  });

  it("explains when Facebook won't answer, and when the place has no page link", async () => {
    const fb = `https://www.facebook.com/refetch-denied-${run}`;
    const { id } = await create(destA, "Refetch Denied", { facebook: fb, sourceUrl: fb });
    fetchPageMock.mockResolvedValueOnce({ ok: false, code: "permission" });
    expect(await refetchFromFacebook(id)).toMatchObject({ ok: false, message: expect.stringMatching(/until Meta approves/) });
    const plain = await create(destA, "No Page Link");
    expect(await refetchFromFacebook(plain.id)).toEqual({ ok: false, message: "This place has no Facebook page link." });
  });

  it("refuses staff who can't edit the place's city", async () => {
    const fb = `https://www.facebook.com/refetch-scope-${run}`;
    const { id } = await create(destA, "Refetch Scoped", { facebook: fb, sourceUrl: fb });
    setStaff("moderator", [destB]);
    fetchPageMock.mockClear();
    expect(await refetchFromFacebook(id)).toEqual({ ok: false, message: "You can't edit this place." });
    expect(fetchPageMock).not.toHaveBeenCalled();
  });
});

describe("place form: author verified", () => {
  it("verifies on create and on edit, and leaves it alone when the field isn't sent", async () => {
    const { id } = await create(destA, "Verified Form Place", { lat: "9.41", authorVerified: "true" });
    const [row] = await db.select().from(places).where(eq(places.id, id));
    expect(row.verifiedById).toBe(staffId);
    const edit = (o: Record<string, string>) => updatePlaceAction({}, form({ id, categoryId, name: "Verified Form Place", lat: "9.41", lng: "126.1563", ...o }));
    await redirected(edit({ tip: "No verified field" }));
    expect((await db.select().from(places).where(eq(places.id, id)))[0].verifiedAt).not.toBeNull();
    await redirected(edit({ authorVerified: "false" }));
    expect((await db.select().from(places).where(eq(places.id, id)))[0].verifiedAt).toBeNull();
  });
});
