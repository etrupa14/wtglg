import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/storage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/storage")>();
  return { ...real, copyObject: vi.fn(async () => {}), deleteObject: vi.fn(async () => {}) };
});
vi.mock("@/lib/jobs", () => ({ enqueuePhotoProcessing: vi.fn(async () => {}), enqueueSeoRefresh: vi.fn(async () => {}) }));

import { db } from "@/db";
import { auditLog, businessInvites, categories, destinations, places, submissions, user } from "@/db/schema";
import type { StaffActor } from "@/lib/permissions";
import { createInvite, respond } from "@/lib/invites/service";
import { listReview } from "@/lib/review";
import { approveSubmission } from "@/lib/submissions/review";
import { PlacePermissionError, PlaceValidationError } from "./errors";
import { updatePlace } from "./service";
import { OWNER_VERIFY_ROLES, canOwnerVerify } from "./owner-verified";

const run = randomUUID().slice(0, 8);
const adminId = `ov-admin-${run}`;
const modId = `ov-mod-${run}`;
const BASE = "http://localhost:3000";
const who = { name: "Maria Santos", role: "owner" as const, contact: "maria@example.test" };
const tokenOf = (link: string) => link.split("/preview/")[1];

let destinationId: string;
let categoryId: string;
const admin: StaffActor = { id: adminId, role: "admin", status: "active", scopedDestinationIds: [] };
// A moderator without place.approve for the test destination. (Today place.edit and place.approve share their rules, so
// "no approve here" means scoped to another destination.)
let noApprove: StaffActor;

async function makePlace(name: string, status: "pending" | "approved" = "approved") {
  const [p] = await db
    .insert(places)
    .values({
      slug: `ov-${run}-${randomUUID().slice(0, 6)}`,
      destinationId,
      categoryId,
      name,
      nameNormalized: name.toLowerCase(),
      location: { x: 121.06, y: 14.55 },
      status,
      publishedAt: status === "approved" ? new Date() : null,
      createdById: adminId,
    })
    .returning();
  return p;
}

const placeRow = async (id: string) => (await db.select().from(places).where(eq(places.id, id)))[0];
const auditFor = (id: string, action: string) => db.select().from(auditLog).where(and(eq(auditLog.entityId, id), eq(auditLog.action, action)));

/** The link that fits the place: "Already published" when it's live, else "Ask first". */
async function ask(placeId: string, opts: { autoPublish?: boolean } = {}) {
  const kind = (await placeRow(placeId)).status === "approved" ? "published" : "ask_first";
  return createInvite(admin, placeId, { baseUrl: BASE, kind, ...opts });
}

async function approveThroughLink(placeId: string) {
  const created = await ask(placeId);
  await respond(tokenOf(created.link), { decision: "approve", ...who });
  return created.id;
}

beforeAll(async () => {
  await db.insert(user).values([
    { id: adminId, name: "Admin", email: `${adminId}@example.test`, role: "admin", status: "active" },
    { id: modId, name: "Mod", email: `${modId}@example.test`, role: "moderator", status: "active" },
  ]);
  [{ id: destinationId }] = await db
    .insert(destinations)
    .values({ slug: `ov-${run}`, name: "Ov", kind: "area", province: "Test", islandGroup: "Luzon", isActive: true, center: { x: 121.06, y: 14.55 } })
    .returning({ id: destinations.id });
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `ov-cat-${run}`, name: "Ov", plural: "Ovs" }).returning({ id: categories.id });
  noApprove = { id: modId, role: "moderator", status: "active", scopedDestinationIds: [randomUUID()] };
});

afterAll(async () => {
  const placeIds = (await db.select({ id: places.id }).from(places).where(eq(places.destinationId, destinationId))).map((p) => p.id);
  if (placeIds.length) {
    const inviteIds = (await db.select({ id: businessInvites.id }).from(businessInvites).where(inArray(businessInvites.placeId, placeIds))).map((r) => r.id);
    const subIds = (await db.select({ id: submissions.id }).from(submissions).where(inArray(submissions.placeId, placeIds))).map((r) => r.id);
    await db.delete(auditLog).where(inArray(auditLog.entityId, [...placeIds, ...inviteIds, ...subIds]));
    await db.delete(places).where(inArray(places.id, placeIds));
  }
  await db.delete(destinations).where(eq(destinations.id, destinationId));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(user).where(inArray(user.id, [adminId, modId]));
});

describe("Owner verified", () => {
  it("is set when the business approves its preview link, pointing at that invite, and audited", async () => {
    const place = await makePlace("Approve Owner");
    const inviteId = await approveThroughLink(place.id);
    const row = await placeRow(place.id);
    expect(row.ownerVerifiedAt).toBeInstanceOf(Date);
    expect(row.ownerVerifiedInviteId).toBe(inviteId);
    const [audit] = await auditFor(place.id, "place.owner_verify");
    expect(audit.actorType).toBe("system");
    expect(audit.after).toMatchObject({ ownerVerifiedInviteId: inviteId });
    // Contact details stay on the invite row, never in the audit.
    expect(JSON.stringify(audit)).not.toContain("example.test");
  });

  it("is set only when the person approving is the owner or a manager", async () => {
    expect(OWNER_VERIFY_ROLES).toEqual(["owner", "manager"]);
    expect([canOwnerVerify("owner"), canOwnerVerify("manager"), canOwnerVerify("staff_of_business"), canOwnerVerify("other"), canOwnerVerify(null)]).toEqual([true, true, false, false, false]);
    const managed = await makePlace("Manager Approves");
    const byManager = await ask(managed.id);
    await respond(tokenOf(byManager.link), { decision: "approve", ...who, role: "manager" });
    expect((await placeRow(managed.id)).ownerVerifiedInviteId).toBe(byManager.id);
    for (const role of ["staff_of_business", "other"] as const) {
      const place = await makePlace(`Approved By ${role}`);
      const created = await ask(place.id);
      await respond(tokenOf(created.link), { decision: "approve", ...who, role });
      const row = await placeRow(place.id);
      expect(row.ownerVerifiedAt, role).toBeNull();
      expect(await auditFor(place.id, "place.owner_verify")).toEqual([]);
    }
  });

  it("is not set by suggested changes", async () => {
    const place = await makePlace("Changes Owner");
    const created = await ask(place.id);
    await respond(tokenOf(created.link), { decision: "changes", ...who, changes: { description: "Family-run since 1998." } });
    expect((await placeRow(place.id)).ownerVerifiedAt).toBeNull();
  });

  it("is cleared when the business declines a later link", async () => {
    // Not live: approved without auto-publish, then asked again.
    const place = await makePlace("Decline Owner", "pending");
    const first = await ask(place.id, { autoPublish: false });
    await respond(tokenOf(first.link), { decision: "approve", ...who });
    expect((await placeRow(place.id)).ownerVerifiedAt).toBeInstanceOf(Date);
    const again = await ask(place.id);
    await respond(tokenOf(again.link), { decision: "decline", ...who });
    const row = await placeRow(place.id);
    expect(row.ownerVerifiedAt).toBeNull();
    expect(row.ownerVerifiedInviteId).toBeNull();
    const [audit] = await auditFor(place.id, "place.owner_unverify");
    expect(audit.after).toMatchObject({ reason: "business_declined" });
  });

  it("is cleared when the business takes its live page down", async () => {
    const place = await makePlace("Take Down Owner");
    await approveThroughLink(place.id);
    const again = await ask(place.id);
    await respond(tokenOf(again.link), { decision: "decline", ...who });
    const row = await placeRow(place.id);
    expect(row).toMatchObject({ status: "hidden", ownerVerifiedAt: null });
    const [audit] = await auditFor(place.id, "place.owner_unverify");
    expect(audit.after).toMatchObject({ reason: "business_take_down" });
  });

  it("is cleared when staff accept the owner's request to be unlisted", async () => {
    const place = await makePlace("Unlist Owner");
    await approveThroughLink(place.id);
    const [sub] = await db
      .insert(submissions)
      .values({ kind: "report", origin: "community", placeId: place.id, payload: { reason: "owner_unlist", note: "" } })
      .returning({ id: submissions.id });
    await approveSubmission(sub.id, admin, { hidePlace: true });
    const row = await placeRow(place.id);
    expect(row.status).toBe("hidden");
    expect(row.ownerVerifiedAt).toBeNull();
    const [audit] = await auditFor(place.id, "place.owner_unverify");
    expect(audit.after).toMatchObject({ reason: "owner_unlist_request" });
    expect(audit.actorId).toBe(adminId);
  });

  it("can be removed by staff with place.approve, and only removed", async () => {
    const place = await makePlace("Manual Owner");
    await approveThroughLink(place.id);

    await expect(updatePlace(place.id, { ownerVerified: false }, noApprove)).rejects.toBeInstanceOf(PlacePermissionError);
    expect((await placeRow(place.id)).ownerVerifiedAt).toBeInstanceOf(Date);
    await expect(updatePlace(place.id, { ownerVerified: true as never }, admin)).rejects.toBeInstanceOf(PlaceValidationError);

    await updatePlace(place.id, { ownerVerified: false }, admin);
    expect((await placeRow(place.id)).ownerVerifiedAt).toBeNull();
    const [audit] = await auditFor(place.id, "place.owner_unverify");
    expect(audit.actorId).toBe(adminId);
    expect(audit.after).toMatchObject({ reason: "staff" });

    // Already off: nothing to do, nothing audited.
    await updatePlace(place.id, { ownerVerified: false }, admin);
    expect(await auditFor(place.id, "place.owner_unverify")).toHaveLength(1);
  });

  it("shows on the business reply in Review", async () => {
    // An approval with auto-publish off leaves a "ready to publish" to-do in Review.
    const place = await makePlace("Review Owner", "pending");
    const created = await ask(place.id, { autoPublish: false });
    await respond(tokenOf(created.link), { decision: "approve", ...who });
    const item = (await listReview(admin, { destinationId })).find((i) => i.key === `business:${created.id}`);
    expect(item?.ownerVerified).toBe(true);
  });
});
