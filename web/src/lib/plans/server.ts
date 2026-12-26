import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories, destinations, planItems, places, plans } from "@/db/schema";
import { createRateLimiter } from "@/lib/rate-limit";
import type { CategorySlug } from "@/lib/types";
import { isUuid } from "./model";
import { MAX_ITEMS, MAX_NAME, MAX_NOTE, MAX_PLANS, type Plan, type PlanItem, type SharedPlan } from "./types";

/**
 * Server-side trip plans, owned by an anonymous guest (cookie; see lib/guests/session).
 * The guest id always comes from the cookie, never from the client. The browser stays the source of
 * truth while editing and syncs snapshots here (syncPlans); visitors get plans back on the same
 * browser if localStorage is cleared, and every plan has a stable share token.
 */

/** Plans a guest may keep on the server. */
const MAX_PLANS_PER_GUEST = 100;
const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });

export class RateLimitedError extends Error {
  constructor() {
    super("Too many plan changes. Try again in a minute.");
  }
}

/** 16 random bytes, URL-safe: 22 characters. */
export const newShareToken = () => randomBytes(16).toString("base64url");
export const SHARE_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

const iso = z.iso.datetime();
const itemSchema = z.object({
  placeId: z.string().min(1).max(120),
  slug: z.string().min(1).max(200),
  destinationSlug: z.string().min(1).max(100),
  note: z.string().max(MAX_NOTE).optional(),
});
const planSchema = z.object({
  id: z.string().refine(isUuid, "Plan ids are UUIDs"),
  name: z.string().transform((s) => s.trim().slice(0, MAX_NAME) || "My plan"),
  destinationSlug: z.string().max(100),
  createdAt: iso,
  updatedAt: iso,
  items: z.array(itemSchema).transform((a) => a.slice(0, MAX_ITEMS)),
});
type ValidPlan = z.infer<typeof planSchema>;

type PlaceRow = {
  id: string;
  slug: string;
  name: string;
  destinationSlug: string;
  category: string;
  lat: number;
  lng: number;
};

const publicPlaceColumns = {
  id: places.id,
  slug: places.slug,
  name: places.name,
  destinationSlug: destinations.slug,
  category: categories.slug,
  location: places.location,
};

function toRow(r: { id: string; slug: string; name: string; destinationSlug: string; category: string; location: { x: number; y: number } }): PlaceRow {
  return { id: r.id, slug: r.slug, name: r.name, destinationSlug: r.destinationSlug, category: r.category, lat: r.location.y, lng: r.location.x };
}

const toItem = (p: PlaceRow, note: string | null): PlanItem => ({
  placeId: p.id,
  slug: p.slug,
  destinationSlug: p.destinationSlug,
  name: p.name,
  category: p.category as CategorySlug,
  // The cover colour is a client-side flourish; server-restored stops start neutral.
  tone: "neutral",
  lat: p.lat,
  lng: p.lng,
  ...(note ? { note } : {}),
});

/** Approved places in active destinations: the only ones a plan may hold or show. */
async function resolvePlaces(refs: { placeId: string; slug: string; destinationSlug: string }[]) {
  const ids = [...new Set(refs.map((r) => r.placeId).filter(isUuid))];
  const slugs = [...new Set(refs.map((r) => r.slug))];
  const base = db
    .select(publicPlaceColumns)
    .from(places)
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .innerJoin(categories, eq(places.categoryId, categories.id));
  const visible = and(eq(places.status, "approved"), eq(destinations.isActive, true));
  const [byIdRows, bySlugRows] = await Promise.all([
    ids.length ? base.where(and(visible, inArray(places.id, ids))) : [],
    slugs.length ? base.where(and(visible, inArray(places.slug, slugs))) : [],
  ]);
  const byId = new Map(byIdRows.map((r) => [r.id, toRow(r)]));
  const byRef = new Map(bySlugRows.map((r) => [`${r.destinationSlug}/${r.slug}`, toRow(r)]));
  /** Database id first; otherwise (legacy `pl_<slug>` ids, or a place whose slug changed with it) destination/slug. */
  return (ref: { placeId: string; slug: string; destinationSlug: string }) =>
    byId.get(ref.placeId) ?? byRef.get(`${ref.destinationSlug}/${ref.slug}`) ?? null;
}

/** Items of the given plans, approved places only, in plan order. */
async function loadItems(planIds: string[]): Promise<Map<string, PlanItem[]>> {
  const out = new Map<string, PlanItem[]>();
  if (!planIds.length) return out;
  const rows = await db
    .select({ planId: planItems.planId, note: planItems.note, ...publicPlaceColumns })
    .from(planItems)
    .innerJoin(places, eq(planItems.placeId, places.id))
    .innerJoin(destinations, eq(places.destinationId, destinations.id))
    .innerJoin(categories, eq(places.categoryId, categories.id))
    .where(and(inArray(planItems.planId, planIds), eq(places.status, "approved"), eq(destinations.isActive, true)))
    .orderBy(asc(planItems.planId), asc(planItems.position));
  for (const r of rows) {
    const list = out.get(r.planId) ?? [];
    list.push(toItem(toRow(r), r.note));
    out.set(r.planId, list);
  }
  return out;
}

const toPlan = (row: typeof plans.$inferSelect & { destinationSlug: string | null }, items: PlanItem[]): Plan => ({
  id: row.id,
  name: row.name,
  // "" = a list across cities ("My places"). Kept as "" so the browser keeps adding to the same list.
  destinationSlug: row.destinationSlug ?? "",
  items,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
  shareToken: row.shareToken,
});

/** All of the guest's plans, newest first, with stops that are still approved. */
export async function listPlans(guestId: string): Promise<Plan[]> {
  if (!isUuid(guestId)) return [];
  const rows = await db
    .select({ plan: plans, destinationSlug: destinations.slug })
    .from(plans)
    .leftJoin(destinations, eq(plans.destinationId, destinations.id))
    .where(eq(plans.guestId, guestId))
    .orderBy(desc(plans.updatedAt));
  const items = await loadItems(rows.map((r) => r.plan.id));
  return rows.map((r) => toPlan({ ...r.plan, destinationSlug: r.destinationSlug }, items.get(r.plan.id) ?? []));
}

/**
 * Upserts the guest's plans from the browser's snapshot, then returns everything the guest has.
 *
 * - Last write wins per plan: a plan is written only when the client's `updatedAt` is newer than the
 *   stored one (the client can't claim the future: timestamps are capped at "now").
 * - A plan id that belongs to another guest is never touched; it comes back in `rejected`.
 * - Stops are resolved to real place ids (database id, else destination/slug for legacy `pl_*` ids);
 *   stops whose place is not approved (or unknown) are dropped, and a place appears once per plan.
 * - Invalid plans are skipped, not fatal. Rate-limited per guest.
 */
export async function syncPlans(guestId: string, input: unknown[]): Promise<{ plans: Plan[]; rejected: string[] }> {
  if (!writeLimiter.allow(guestId)) throw new RateLimitedError();

  const seen = new Set<string>();
  const valid: ValidPlan[] = [];
  for (const raw of input.slice(0, MAX_PLANS)) {
    const parsed = planSchema.safeParse(raw);
    if (parsed.success && !seen.has(parsed.data.id)) {
      seen.add(parsed.data.id);
      valid.push(parsed.data);
    }
  }
  if (!valid.length) return { plans: await listPlans(guestId), rejected: [] };

  const existing = await db
    .select({ id: plans.id, guestId: plans.guestId, updatedAt: plans.updatedAt })
    .from(plans)
    .where(inArray(plans.id, valid.map((p) => p.id)));
  const existingById = new Map(existing.map((e) => [e.id, e]));
  const count = (await db.select({ id: plans.id }).from(plans).where(eq(plans.guestId, guestId))).length;

  const rejected: string[] = [];
  const toWrite: { plan: ValidPlan; isNew: boolean }[] = [];
  let room = MAX_PLANS_PER_GUEST - count;
  for (const plan of valid) {
    const found = existingById.get(plan.id);
    if (!found) {
      if (room > 0) {
        toWrite.push({ plan, isNew: true });
        room--;
      }
    } else if (found.guestId !== guestId) {
      rejected.push(plan.id);
    } else if (new Date(plan.updatedAt) > found.updatedAt) {
      toWrite.push({ plan, isNew: false });
    }
  }

  if (toWrite.length) {
    const resolve = await resolvePlaces(toWrite.flatMap((w) => w.plan.items));
    const destSlugs = [...new Set(toWrite.map((w) => w.plan.destinationSlug).filter(Boolean))];
    const destRows = destSlugs.length ? await db.select({ id: destinations.id, slug: destinations.slug }).from(destinations).where(inArray(destinations.slug, destSlugs)) : [];
    const destId = new Map(destRows.map((d) => [d.slug, d.id]));
    const now = new Date();
    const clamp = (s: string) => {
      const d = new Date(s);
      return d > now ? now : d;
    };

    await db.transaction(async (tx) => {
      for (const { plan, isNew } of toWrite) {
        const updatedAt = clamp(plan.updatedAt);
        const destinationId = destId.get(plan.destinationSlug) ?? null;
        if (isNew) {
          await tx.insert(plans).values({ id: plan.id, guestId, destinationId, name: plan.name, shareToken: newShareToken(), createdAt: clamp(plan.createdAt), updatedAt });
        } else {
          // Guarded by guest id again: ownership is checked in the statement, not only before it.
          await tx.update(plans).set({ name: plan.name, destinationId, updatedAt }).where(and(eq(plans.id, plan.id), eq(plans.guestId, guestId)));
          await tx.delete(planItems).where(eq(planItems.planId, plan.id));
        }
        const rows: (typeof planItems.$inferInsert)[] = [];
        const used = new Set<string>();
        for (const item of plan.items) {
          const place = resolve(item);
          if (!place || used.has(place.id)) continue;
          used.add(place.id);
          rows.push({ planId: plan.id, placeId: place.id, position: rows.length, note: item.note?.trim() || null });
        }
        if (rows.length) await tx.insert(planItems).values(rows);
      }
    });
  }

  return { plans: await listPlans(guestId), rejected };
}

/** Deletes one of the guest's plans. False when there was no such plan for this guest. */
export async function deletePlan(guestId: string, planId: string): Promise<boolean> {
  if (!isUuid(guestId) || !isUuid(planId)) return false;
  if (!writeLimiter.allow(guestId)) throw new RateLimitedError();
  const gone = await db.delete(plans).where(and(eq(plans.id, planId), eq(plans.guestId, guestId))).returning({ id: plans.id });
  return gone.length > 0;
}

/** Public read by share token. Only approved places are shown; null for an unknown token. */
export async function getSharedPlan(shareToken: string): Promise<SharedPlan | null> {
  if (!SHARE_TOKEN.test(shareToken)) return null;
  const [row] = await db
    .select({ plan: plans, destinationSlug: destinations.slug, destinationName: destinations.name })
    .from(plans)
    .leftJoin(destinations, eq(plans.destinationId, destinations.id))
    .where(eq(plans.shareToken, shareToken))
    .limit(1);
  if (!row) return null;
  const items = (await loadItems([row.plan.id])).get(row.plan.id) ?? [];
  return {
    name: row.plan.name,
    destinationSlug: row.destinationSlug ?? items[0]?.destinationSlug ?? "",
    destinationName: row.destinationName,
    items,
  };
}
