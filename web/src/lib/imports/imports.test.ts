import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { auditLog, categories, destinations, places, sourceImports, submissions, user } from "@/db/schema";

const { revalidateTag } = vi.hoisted(() => ({ revalidateTag: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag, cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { db } from "@/db";
import { createPlace } from "../places";
import { extractIdentifiers } from "../identity";
import type { StaffActor } from "../permissions";
import { approveSubmission, getSubmission, listQueue } from "../submissions";
import { ImportDuplicateUrlError, ImportForbiddenError, ImportValidationError, createImport, findImportByUrl, listImports, recordPlaceSource } from ".";
import { linksFor } from "./schemas";

const run = randomUUID().slice(0, 8);
const adminId = `imp-admin-${run}`;
const modId = `imp-mod-${run}`;
const HERE = { lat: 9.7869, lng: 126.1563 };
const POST = `https://www.facebook.com/groups/${run}/posts/1001/?mibextid=x`;

let destA: string;
let destB: string;
let categoryId: string;
const admin: StaffActor = { id: adminId, role: "admin", status: "active", scopedDestinationIds: [] };
let modB: StaffActor;
const placeIds: string[] = [];

const place = (over: Record<string, unknown> = {}) => ({
  name: "Tidal Cafe",
  destinationId: destA,
  categoryId,
  pin: `${HERE.lat}, ${HERE.lng}`,
  description: "Balcony cafe over the water.",
  ...over,
});

beforeAll(async () => {
  await db.insert(user).values([
    { id: adminId, name: "Admin", email: `${adminId}@example.test`, role: "admin", status: "active" },
    { id: modId, name: "Mod", email: `${modId}@example.test`, role: "moderator", status: "active" },
  ]);
  const [a, b] = await db
    .insert(destinations)
    .values([
      { slug: `imp-a-${run}`, name: "Imp A", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: HERE.lng, y: HERE.lat } },
      { slug: `imp-b-${run}`, name: "Imp B", kind: "area", province: "Test", islandGroup: "Visayas", isActive: true, center: { x: 120, y: 15 } },
    ])
    .returning();
  destA = a.id;
  destB = b.id;
  [{ id: categoryId }] = await db.insert(categories).values({ slug: `imp-cat-${run}`, name: "Imp", plural: "Imps" }).returning({ id: categories.id });
  modB = { id: modId, role: "moderator", status: "active", scopedDestinationIds: [destB] };
});

afterAll(async () => {
  const subs = await db.select({ id: submissions.id }).from(submissions).where(inArray(submissions.staffId, [adminId, modId]));
  const imports = await db.select({ id: sourceImports.id }).from(sourceImports).where(inArray(sourceImports.createdById, [adminId, modId]));
  const created = await db.select({ placeId: submissions.placeId }).from(submissions).where(inArray(submissions.staffId, [adminId, modId]));
  const allPlaces = [...new Set([...placeIds, ...created.map((c) => c.placeId).filter((p): p is string => !!p)])];
  const ids = [...subs.map((s) => s.id), ...imports.map((i) => i.id), ...allPlaces];
  if (ids.length) await db.delete(auditLog).where(inArray(auditLog.entityId, ids));
  if (subs.length) await db.delete(submissions).where(inArray(submissions.id, subs.map((s) => s.id)));
  if (imports.length) await db.delete(sourceImports).where(inArray(sourceImports.id, imports.map((i) => i.id)));
  const extra = await db.select({ id: places.id }).from(places).where(inArray(places.destinationId, [destA, destB]));
  const placesToDelete = [...new Set([...allPlaces, ...extra.map((p) => p.id)])];
  if (placesToDelete.length) {
    await db.delete(auditLog).where(inArray(auditLog.entityId, placesToDelete));
    await db.delete(places).where(inArray(places.id, placesToDelete));
  }
  await db.delete(destinations).where(inArray(destinations.id, [destA, destB]));
  await db.delete(categories).where(eq(categories.id, categoryId));
  await db.delete(user).where(inArray(user.id, [adminId, modId]));
});

describe("createImport", () => {
  it("stores the platform and cleaned URL only, and one pending import submission per place with likely duplicates", async () => {
    const existing = await createPlace({ destinationId: destA, categoryId, name: "Tidal Cafe", lat: HERE.lat, lng: HERE.lng }, { type: "staff", staff: admin, approve: true });
    placeIds.push(existing.id);

    const result = await createImport(admin, {
      url: POST,
      places: [
        place({ facebook: "https://www.facebook.com/TidalCafeSiargao?mibextid=1", instagram: "@tidal.cafe", phone: "0917 123 4567", website: "https://www.tidalcafe.ph/menu" }),
        place({ name: "Cloud 9 Boardwalk Bar", pin: "https://www.google.com/maps/@9.8,126.16,17z/data=!3d9.81!4d126.16" }),
      ],
    });
    expect(result).toMatchObject({ platform: "facebook", reusedImport: false });
    expect(result.submissionIds).toHaveLength(2);

    const [imp] = await db.select().from(sourceImports).where(eq(sourceImports.id, result.importId));
    expect(imp).toMatchObject({ platform: "facebook", url: `https://facebook.com/groups/${run}/posts/1001`, rawText: "", rawMedia: [], createdById: adminId });

    const rows = await db.select().from(submissions).where(inArray(submissions.id, result.submissionIds));
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r).toMatchObject({ kind: "new_place", origin: "import", status: "pending", staffId: adminId, guestId: null, sourceImportId: result.importId });
    const first = rows.find((r) => r.payload.name === "Tidal Cafe")!;
    expect(first.payload).toMatchObject({ destinationId: destA, categoryId, lat: HERE.lat, lng: HERE.lng, description: "Balcony cafe over the water.", why: "", phone: "0917 123 4567" });
    expect(first.matchCandidates.map((c) => c.placeId)).toContain(existing.id);
    // the post URL and any post content never end up in the place payload
    expect(JSON.stringify(first.payload)).not.toContain(run);

    const audit = await db.select().from(auditLog).where(inArray(auditLog.entityId, [result.importId, ...result.submissionIds]));
    expect(audit.map((a) => a.action).sort()).toEqual(["import.create", "submission.create", "submission.create"]);
  });

  it("round-trips the business links into identifiers when approved", async () => {
    const result = await createImport(admin, {
      url: `https://www.instagram.com/p/${run}/?igsh=abc`,
      places: [place({ name: "Roundtrip Roasters", pin: "9.9, 126.2", instagram: "https://instagram.com/roundtrip", threads: "@roundtrip", website: "roundtrip.ph", phone: "+63 917 555 0101" })],
    });
    const [row] = await db.select().from(submissions).where(eq(submissions.id, result.submissionIds[0]));
    const ids = extractIdentifiers((row.payload.links as string[]).join("\n"));
    expect(ids.map((i) => `${i.kind}:${i.valueNormalized}`).sort()).toEqual(
      ["instagram_handle:roundtrip", "phone:+639175550101", "threads_handle:roundtrip", "website_domain:roundtrip.ph"].sort(),
    );
    const { placeId } = await approveSubmission(row.id, admin);
    expect(placeId).toBeTruthy();
    const detail = await getSubmission(row.id, admin);
    expect(detail.item).toMatchObject({ origin: "import", status: "approved", source: { platform: "instagram", url: `https://instagram.com/p/${run}` } });
  });

  it("refuses the same post twice, and adds more places to the earlier import when told to", async () => {
    const url = `https://m.facebook.com/groups/${run}/posts/2002/`;
    const first = await createImport(admin, { url, places: [place({ name: "Dup Post Cafe" })] });
    const again = await createImport(admin, { url: `${url}?fbclid=1`, places: [place({ name: "Dup Post Cafe" })] }).catch((e) => e);
    expect(again).toBeInstanceOf(ImportDuplicateUrlError);
    expect(again.existingImportId).toBe(first.importId);

    const more = await createImport(admin, { url, places: [place({ name: "Second Mention", pin: "9.8, 126.1" })], allowDuplicateUrl: true });
    expect(more).toMatchObject({ importId: first.importId, reusedImport: true });
    expect(await db.select().from(sourceImports).where(eq(sourceImports.url, `https://facebook.com/groups/${run}/posts/2002`))).toHaveLength(1);

    const earlier = await findImportByUrl(admin, `facebook.com/groups/${run}/posts/2002?utm_source=x`);
    expect(earlier?.id).toBe(first.importId);
    expect(earlier?.places.map((p) => p.name)).toEqual(["Dup Post Cafe", "Second Mention"]);
  });

  it("explains each problem by place and field, and writes nothing", async () => {
    const before = await db.select().from(sourceImports).where(eq(sourceImports.createdById, adminId));
    const err = await createImport(admin, {
      url: "not a link",
      places: [place({ name: "", pin: "somewhere" }), place({ pin: "35.68, 139.69" })],
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ImportValidationError);
    expect(Object.keys(err.fieldErrors).sort()).toEqual(["places.0.name", "places.0.pin", "places.1.pin", "url"]);

    // Business links must be the business's own page, never a post, group or person (checked once the rest is valid).
    const links = await createImport(admin, {
      url: POST,
      places: [
        place({ facebook: "https://facebook.com/groups/123/posts/9", threads: "https://threads.net/@someone/post/abc" }),
        place({ instagram: "https://instagram.com/p/Cabc/", destinationId: randomUUID() }),
      ],
    }).catch((e) => e);
    expect(Object.keys(links.fieldErrors).sort()).toEqual(["places.0.facebook", "places.0.threads", "places.1.instagram"]);
    const unknown = await createImport(admin, { url: POST, places: [place({ destinationId: randomUUID() })] }).catch((e) => e);
    expect(unknown.fieldErrors["places.0.destinationId"]).toBeDefined();
    expect(await db.select().from(sourceImports).where(eq(sourceImports.createdById, adminId))).toHaveLength(before.length);

    expect(await createImport(admin, { url: POST, places: [] }).catch((e) => e)).toBeInstanceOf(ImportValidationError);
    const short = await createImport(admin, { url: POST, places: [place({ pin: "https://maps.app.goo.gl/abc" })] }).catch((e) => e);
    expect(short.fieldErrors["places.0.pin"]).toMatch(/shortened/);
  });

  it("checks permission per destination, all or nothing", async () => {
    const url = `https://www.threads.net/@someone/post/${run}`;
    const denied = await createImport(modB, { url, places: [place({ destinationId: destB, pin: "15, 120", name: "Allowed" }), place({ name: "Not allowed" })] }).catch((e) => e);
    expect(denied).toBeInstanceOf(ImportForbiddenError);
    expect(await db.select().from(sourceImports).where(eq(sourceImports.url, `https://threads.net/@someone/post/${run}`))).toHaveLength(0);

    const disabled: StaffActor = { ...admin, status: "disabled" };
    expect(await createImport(disabled, { url, places: [place()] }).catch((e) => e)).toBeInstanceOf(ImportForbiddenError);

    const ok = await createImport(modB, { url, places: [place({ destinationId: destB, pin: "15, 120" })] });
    expect(ok.platform).toBe("threads");
  });
});

describe("queue and imports list", () => {
  it("lists imported items with their source, filters by origin, and scopes imports to the staff member's destinations", async () => {
    const url = `https://example.com/blog/${run}`;
    const made = await createImport(admin, { url, places: [place({ name: "Blog Find", destinationId: destA })] });
    expect(made.platform).toBe("other");

    const imported = await listQueue(admin, { origin: "import", limit: 100 });
    const item = imported.items.find((i) => i.id === made.submissionIds[0])!;
    expect(item.source).toEqual({ platform: "other", url: `https://example.com/blog/${run}` });
    expect((await listQueue(admin, { origin: "community", limit: 100 })).items.some((i) => i.id === item.id)).toBe(false);

    const all = await listImports(admin, 100);
    expect(all.find((i) => i.id === made.importId)?.places).toMatchObject([{ name: "Blog Find", status: "pending", destinationName: "Imp A" }]);
    // moderator limited to destination B did not make it and has no place in it
    expect((await listImports(modB, 100)).some((i) => i.id === made.importId)).toBe(false);
    expect(await findImportByUrl(modB, url)).toBeNull();
  });
});

describe("linksFor", () => {
  it("never emits a post link", () => {
    expect(linksFor([{ kind: "facebook_url", valueNormalized: "facebook.com/tidal" }])).toEqual(["https://facebook.com/tidal"]);
  });
});

describe("recordPlaceSource", () => {
  it("keeps the cleaned link for a hand-added place, reuses it for the same link, and ignores non-links", async () => {
    const created = await createPlace({ destinationId: destA, categoryId, name: "Hand Added", lat: 9.71, lng: 126.11 }, { type: "staff", staff: admin });
    placeIds.push(created.id);
    const url = `https://www.facebook.com/HandAdded${run}/?mibextid=1`;

    const first = await recordPlaceSource(admin, { url, placeId: created.id });
    const second = await recordPlaceSource(admin, { url, placeId: created.id });
    expect(first).toMatchObject({ platform: "facebook" });
    expect(second?.importId).toBe(first?.importId);
    const rows = await db.select().from(sourceImports).where(eq(sourceImports.url, `https://facebook.com/HandAdded${run}`));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ createdById: adminId, rawText: "", rawMedia: [] });
    const audit = await db.select().from(auditLog).where(eq(auditLog.entityId, first!.importId));
    expect(audit.map((a) => a.action)).toEqual(["import.place_source", "import.place_source"]);

    expect(await recordPlaceSource(admin, { url: "not a link", placeId: created.id })).toBeNull();
    await expect(recordPlaceSource({ ...admin, status: "disabled" }, { url, placeId: created.id })).rejects.toBeInstanceOf(ImportForbiddenError);
  });

  it("needs the place to exist and import.create for its destination", async () => {
    const created = await createPlace({ destinationId: destA, categoryId, name: "Scoped Source", lat: 9.72, lng: 126.12 }, { type: "staff", staff: admin });
    placeIds.push(created.id);
    const url = `https://www.facebook.com/ScopedSource${run}`;
    // A moderator scoped to another destination can't attach a source to this place...
    await expect(recordPlaceSource(modB, { url, placeId: created.id })).rejects.toBeInstanceOf(ImportForbiddenError);
    // ...nor to one that doesn't exist (or isn't an id at all).
    await expect(recordPlaceSource(admin, { url, placeId: randomUUID() })).rejects.toBeInstanceOf(ImportValidationError);
    await expect(recordPlaceSource(admin, { url, placeId: "nope" })).rejects.toBeInstanceOf(ImportValidationError);
    expect(await db.select().from(sourceImports).where(eq(sourceImports.url, `https://facebook.com/ScopedSource${run}`))).toEqual([]);
    // Scoped to the right destination: fine.
    const modA: StaffActor = { ...modB, scopedDestinationIds: [destA] };
    await expect(recordPlaceSource(modA, { url, placeId: created.id })).resolves.toMatchObject({ platform: "facebook" });
  });
});
