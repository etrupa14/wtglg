import "server-only";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { destinations, neighbourhoods, places } from "@/db/schema";
import { writeAudit } from "../audit";
import { revalidatePublicData } from "../data";
import { slugify, uniqueSlug } from "../identity";
import { can, type StaffActor } from "../permissions";
import { db, type Executor } from "../places/db";
import { enqueueSeoRefresh } from "../seo/queue";
import { citySlugTaken } from "../slugs";
import { cleanAliases, matchNeighbourhood, type NeighbourhoodRef } from "./match";

/**
 * Neighbourhoods: what locals call part of a city (see the `neighbourhoods` table). Managed per city by staff with
 * `neighbourhood.manage`; every change is audited, refreshes public pages and queues the SEO job (pages move with it).
 */

export class NeighbourhoodError extends Error {
  constructor(
    message: string,
    readonly code: "not_found" | "forbidden" | "invalid" | "wrong_city" = "invalid",
  ) {
    super(message);
    this.name = "NeighbourhoodError";
  }
}

export type NeighbourhoodRow = typeof neighbourhoods.$inferSelect;
export type NeighbourhoodWithCount = NeighbourhoodRow & { placeCount: number };

const nameSchema = z.string().trim().min(1, "Enter a name.").max(60, "Keep the name under 60 characters.");
const staffAudit = (staff: StaffActor) => ({ type: "staff" as const, id: staff.id });

function authorize(staff: StaffActor, destinationId: string) {
  if (!can(staff, "neighbourhood.manage", { destinationId })) throw new NeighbourhoodError("You can't manage neighbourhoods in this city.", "forbidden");
}

async function destinationSlug(executor: Executor, destinationId: string): Promise<string> {
  const [d] = await executor.select({ slug: destinations.slug }).from(destinations).where(eq(destinations.id, destinationId));
  if (!d) throw new NeighbourhoodError("That city doesn't exist.", "not_found");
  return d.slug;
}

/** A free slug for `name` in the city: not a topic, a place (or its redirect) or another neighbourhood. */
async function slugFor(executor: Executor, destinationId: string, citySlug: string, name: string, exceptId?: string): Promise<string> {
  const base = slugify(name, citySlug);
  return uniqueSlug(base === "place" ? "area" : base, (slug) => citySlugTaken(executor, destinationId, slug, { neighbourhoodId: exceptId }));
}

/** A city's neighbourhoods, A-Z, with how many places (any status but merged) point at each. */
export async function listNeighbourhoods(executor: Executor, destinationId: string): Promise<NeighbourhoodWithCount[]> {
  const rows = await executor
    .select({
      n: neighbourhoods,
      placeCount: sql<number>`(select count(*)::int from places p where p.neighbourhood_id = ${neighbourhoods.id} and p.status <> 'merged')`,
    })
    .from(neighbourhoods)
    .where(eq(neighbourhoods.destinationId, destinationId))
    .orderBy(asc(neighbourhoods.name));
  return rows.map((r) => ({ ...r.n, placeCount: r.placeCount }));
}

/** Every neighbourhood of these cities (the editor's picker), A-Z. */
export async function neighbourhoodsByDestination(executor: Executor, destinationIds: string[]): Promise<Record<string, NeighbourhoodRef[]>> {
  if (!destinationIds.length) return {};
  const rows = await executor
    .select({ id: neighbourhoods.id, destinationId: neighbourhoods.destinationId, name: neighbourhoods.name, slug: neighbourhoods.slug, aliases: neighbourhoods.aliases })
    .from(neighbourhoods)
    .where(inArray(neighbourhoods.destinationId, destinationIds))
    .orderBy(asc(neighbourhoods.name));
  const out: Record<string, NeighbourhoodRef[]> = {};
  for (const { destinationId, ...n } of rows) (out[destinationId] ??= []).push(n);
  return out;
}

/** The city's neighbourhood called `text` (name or alias, case/accents/"Brgy." ignored), or null. */
export async function findNeighbourhoodByText(executor: Executor, destinationId: string, text: string | null | undefined): Promise<NeighbourhoodRow | null> {
  if (!text?.trim()) return null;
  const rows = await executor.select().from(neighbourhoods).where(eq(neighbourhoods.destinationId, destinationId));
  return matchNeighbourhood(rows, text);
}

/** Throws unless the neighbourhood exists and is in `destinationId` (a place can't point at another city's area). */
export async function assertNeighbourhoodInCity(executor: Executor, neighbourhoodId: string, destinationId: string): Promise<void> {
  const [row] = await executor.select({ destinationId: neighbourhoods.destinationId }).from(neighbourhoods).where(eq(neighbourhoods.id, neighbourhoodId));
  if (!row) throw new NeighbourhoodError("That neighbourhood no longer exists.", "not_found");
  if (row.destinationId !== destinationId) throw new NeighbourhoodError("That neighbourhood is in another city.", "wrong_city");
}

async function placeIdsIn(executor: Executor, neighbourhoodIds: string[]): Promise<string[]> {
  if (!neighbourhoodIds.length) return [];
  const rows = await executor.select({ id: places.id }).from(places).where(inArray(places.neighbourhoodId, neighbourhoodIds));
  return rows.map((r) => r.id);
}

/**
 * Adds a neighbourhood to a city. Pass a transaction to create it as part of a bigger change (the place editor's
 * "add new"); the caller then refreshes. If one with the same name or alias exists, that one is returned instead.
 */
export async function createNeighbourhood(
  input: { destinationId: string; name: string; aliases?: string | string[] },
  staff: StaffActor,
  executor: Executor = db,
): Promise<NeighbourhoodRow> {
  authorize(staff, input.destinationId);
  const name = nameSchema.safeParse(input.name);
  if (!name.success) throw new NeighbourhoodError(name.error.issues[0].message);
  const existing = await findNeighbourhoodByText(executor, input.destinationId, name.data);
  if (existing) return existing;
  const citySlug = await destinationSlug(executor, input.destinationId);
  const slug = await slugFor(executor, input.destinationId, citySlug, name.data);
  const [row] = await executor
    .insert(neighbourhoods)
    .values({ destinationId: input.destinationId, name: name.data, slug, aliases: cleanAliases(input.aliases ?? [], name.data) })
    .returning();
  await writeAudit(executor, { actor: staffAudit(staff), action: "neighbourhood.create", entityType: "neighbourhood", entityId: row.id, after: { name: row.name, slug: row.slug, aliases: row.aliases, destinationId: row.destinationId } });
  return row;
}

/** Renames (the slug follows, so its page moves) and/or replaces the aliases. */
export async function updateNeighbourhood(id: string, patch: { name?: string; aliases?: string | string[] }, staff: StaffActor): Promise<NeighbourhoodRow> {
  const { row, citySlug, placeIds, changed } = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(neighbourhoods).where(eq(neighbourhoods.id, id)).for("update");
    if (!before) throw new NeighbourhoodError("That neighbourhood no longer exists.", "not_found");
    authorize(staff, before.destinationId);
    const citySlug = await destinationSlug(tx, before.destinationId);
    const set: Partial<typeof neighbourhoods.$inferInsert> = {};
    let name = before.name;
    if (patch.name !== undefined) {
      const parsed = nameSchema.safeParse(patch.name);
      if (!parsed.success) throw new NeighbourhoodError(parsed.error.issues[0].message);
      if (parsed.data !== before.name) {
        const clash = matchNeighbourhood(
          (await tx.select().from(neighbourhoods).where(eq(neighbourhoods.destinationId, before.destinationId))).filter((n) => n.id !== id),
          parsed.data,
        );
        if (clash) throw new NeighbourhoodError(`${clash.name} already uses that name. Merge them instead.`);
        name = parsed.data;
        set.name = name;
        set.slug = await slugFor(tx, before.destinationId, citySlug, name, id);
      }
    }
    if (patch.aliases !== undefined) set.aliases = cleanAliases(patch.aliases, name);
    if (!Object.keys(set).length) return { row: before, citySlug, placeIds: [] as string[], changed: false };
    const [after] = await tx.update(neighbourhoods).set(set).where(eq(neighbourhoods.id, id)).returning();
    await writeAudit(tx, {
      actor: staffAudit(staff), action: "neighbourhood.update", entityType: "neighbourhood", entityId: id,
      before: { name: before.name, slug: before.slug, aliases: before.aliases }, after: { name: after.name, slug: after.slug, aliases: after.aliases },
    });
    return { row: after, citySlug, placeIds: await placeIdsIn(tx, [id]), changed: true };
  });
  if (changed) await afterChange([citySlug], placeIds, row.destinationId);
  return row;
}

/** Folds `sourceId` into `targetId` (same city): its places move, its name and aliases become aliases of the target. */
export async function mergeNeighbourhoods(sourceId: string, targetId: string, staff: StaffActor): Promise<NeighbourhoodRow> {
  if (sourceId === targetId) throw new NeighbourhoodError("Pick a different neighbourhood to merge into.");
  const { target, citySlug, placeIds } = await db.transaction(async (tx) => {
    const rows = await tx.select().from(neighbourhoods).where(inArray(neighbourhoods.id, [sourceId, targetId])).for("update");
    const source = rows.find((r) => r.id === sourceId);
    const target = rows.find((r) => r.id === targetId);
    if (!source || !target) throw new NeighbourhoodError("One of the neighbourhoods no longer exists.", "not_found");
    if (source.destinationId !== target.destinationId) throw new NeighbourhoodError("Both neighbourhoods must be in the same city.", "wrong_city");
    authorize(staff, target.destinationId);
    const moved = await tx.update(places).set({ neighbourhoodId: targetId, updatedAt: new Date() }).where(eq(places.neighbourhoodId, sourceId)).returning({ id: places.id });
    const aliases = cleanAliases([...target.aliases, source.name, ...source.aliases], target.name);
    const [after] = await tx.update(neighbourhoods).set({ aliases }).where(eq(neighbourhoods.id, targetId)).returning();
    await tx.delete(neighbourhoods).where(eq(neighbourhoods.id, sourceId));
    await writeAudit(tx, {
      actor: staffAudit(staff), action: "neighbourhood.merge", entityType: "neighbourhood", entityId: sourceId,
      before: { name: source.name, slug: source.slug }, after: { mergedInto: targetId, movedPlaces: moved.length },
    });
    return { target: after, citySlug: await destinationSlug(tx, after.destinationId), placeIds: [...moved.map((m) => m.id), ...(await placeIdsIn(tx, [targetId]))] };
  });
  await afterChange([citySlug], placeIds, target.destinationId);
  return target;
}

/** Public pages show the neighbourhood name, and the SEO pages move with it. */
async function afterChange(citySlugs: string[], placeIds: string[], destinationId: string) {
  revalidatePublicData(citySlugs);
  await enqueueSeoRefresh({ placeIds: [...new Set(placeIds)], destinationIds: [destinationId] });
}

/**
 * For the place service: the neighbourhood to store for a place given what the caller sent. An explicit id wins
 * (checked against the city); otherwise free `area` text is matched by name or alias. `area` is what to keep in the
 * legacy column: cleared once matched.
 */
export async function resolvePlaceNeighbourhood(
  executor: Executor,
  destinationId: string,
  input: { neighbourhoodId?: string | null; area?: string },
): Promise<{ neighbourhoodId?: string | null; area?: string }> {
  if (input.neighbourhoodId !== undefined) {
    if (input.neighbourhoodId) await assertNeighbourhoodInCity(executor, input.neighbourhoodId, destinationId);
    return { neighbourhoodId: input.neighbourhoodId, ...(input.neighbourhoodId ? { area: "" } : input.area !== undefined ? { area: input.area } : {}) };
  }
  if (input.area === undefined) return {};
  const hit = await findNeighbourhoodByText(executor, destinationId, input.area);
  return hit ? { neighbourhoodId: hit.id, area: "" } : { area: input.area };
}
