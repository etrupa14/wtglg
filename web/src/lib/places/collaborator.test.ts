import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { auditLog, categories, destinations, photos, places, user } from "@/db/schema";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { db } from "@/db";
import type { StaffActor, StaffRole } from "@/lib/permissions";
import { updatePhotoDetails } from "@/lib/photos/admin";
import { requestStaffPhotoUpload, setPhotoStatus } from "@/lib/photos/intake";
import { listReview, reviewCount } from "@/lib/review";
import { PlacePermissionError, approvePlace, createPlace, hidePlace, rejectPlace, updatePlace } from ".";

const run = randomUUID().slice(0, 8);
const actor = (name: string, role: StaffRole): StaffActor => ({ id: `${name}-${run}`, role, status: "active", scopedDestinationIds: [] });
const admin = actor("admin", "admin");
const ana = actor("ana", "collaborator");
const ben = actor("ben", "collaborator");
let destinationId: string;
let categoryId: string;
const placeIds: string[] = [];

async function add(staff: StaffActor, name: string, approve = false) {
  const p = await createPlace({ destinationId, categoryId, name, lat: 14.56, lng: 121.07 }, { type: "staff", staff, approve });
  placeIds.push(p.id);
  return p;
}
const upload = (placeId: string, staff: StaffActor, publishWhenReady = false) =>
  requestStaffPhotoUpload({ placeId, contentType: "image/jpeg", sizeBytes: 1000, rightsConfirmed: true, publishWhenReady }, staff);

beforeAll(async () => {
  await db.insert(user).values([admin, ana, ben].map((s) => ({ id: s.id, name: s.id, email: `${s.id}@example.test`, role: s.role, status: "active" as const })));
  [{ id: destinationId }] = await db.insert(destinations).values({ slug: `collab-${run}`, name: "Collab", kind: "city", province: "Test", islandGroup: "Luzon", center: { x: 121, y: 14 } }).returning();
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `collab-${run}`, name: "Collab", plural: "Collabs" }).returning();
});

afterAll(async () => {
  if (placeIds.length) {
    const ids = (await db.select({ id: photos.id }).from(photos).where(inArray(photos.placeId, placeIds))).map((p) => p.id);
    await db.delete(auditLog).where(inArray(auditLog.entityId, [...ids, ...placeIds]));
    await db.delete(places).where(inArray(places.id, placeIds));
  }
  await db.delete(destinations).where(eq(destinations.id, destinationId));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(user).where(inArray(user.id, [admin.id, ana.id, ben.id]));
});

describe("collaborators", () => {
  it("add places as drafts that wait for review, and can't publish them", async () => {
    const draft = await add(ana, "Ana's cafe");
    expect(draft).toMatchObject({ status: "pending", publishedAt: null, createdById: ana.id });
    await expect(add(ana, "Straight to public", true)).rejects.toThrow(PlacePermissionError);
    for (const decide of [approvePlace, hidePlace]) await expect(decide(draft.id, ana)).rejects.toThrow(PlacePermissionError);
    await expect(rejectPlace(draft.id, ana, "no")).rejects.toThrow(PlacePermissionError);
    await expect(updatePlace(draft.id, { authorVerified: true }, ana)).rejects.toThrow(PlacePermissionError);

    const items = await listReview(admin, { destinationId });
    expect(items.find((i) => i.key === `draft:${draft.id}`)).toMatchObject({ type: "draft", detail: `Added by ${ana.id}` });
    expect(await listReview(ana)).toEqual([]);
    expect(await reviewCount(ana)).toBe(0);
  });

  it("edit their own draft until it is reviewed, and never anyone else's", async () => {
    const draft = await add(ana, "Edit me");
    expect(await updatePlace(draft.id, { tip: "Go early" }, ana)).toMatchObject({ tip: "Go early" });
    await expect(updatePlace(draft.id, { tip: "Mine now" }, ben)).rejects.toThrow(PlacePermissionError);
    const live = await add(admin, "Already public", true);
    await expect(updatePlace(live.id, { tip: "Vandal" }, ana)).rejects.toThrow(PlacePermissionError);

    await approvePlace(draft.id, admin);
    await expect(updatePlace(draft.id, { tip: "After approval" }, ana)).rejects.toThrow(PlacePermissionError);
  });

  it("add photos to their own draft only, and can't approve them", async () => {
    const draft = await add(ana, "Photo spot");
    const { photoId } = await upload(draft.id, ana);
    await updatePhotoDetails(photoId, { caption: "The counter", credit: "Ana", sourceUrl: "" }, ana);
    await expect(updatePhotoDetails(photoId, { caption: "x", credit: "", sourceUrl: "" }, ben)).rejects.toMatchObject({ code: "forbidden" });
    await expect(setPhotoStatus(photoId, "approved", ana)).rejects.toMatchObject({ code: "forbidden" });
    await expect(upload(draft.id, ana, true)).rejects.toMatchObject({ code: "forbidden" });
    await expect(upload(draft.id, ben)).rejects.toMatchObject({ code: "forbidden" });

    await approvePlace(draft.id, admin);
    await expect(upload(draft.id, ana)).rejects.toMatchObject({ code: "forbidden" });
    await expect(updatePhotoDetails(photoId, { caption: "late", credit: "", sourceUrl: "" }, ana)).rejects.toMatchObject({ code: "forbidden" });
  });
});
