/**
 * Pure plan logic shared by the browser store (and unit-tested without a browser): item matching,
 * the v1 -> v2 storage migration, merging server plans into local ones, reordering.
 */
import { distanceKm } from "../maps";
import { MAX_ITEMS, MAX_NAME, MAX_NOTE, MAX_PLANS, type Plan, type PlanItem } from "./types";

export type State = { guestId: string | null; plans: Plan[]; /** Plan ids deleted here that the server may still hold. */ deleted: string[] };
export const EMPTY_STATE: State = { guestId: null, plans: [], deleted: [] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID.test(s);

export type ItemRef = Pick<PlanItem, "placeId" | "slug" | "destinationSlug">;

/**
 * The same place? Matches the database id, or `destinationSlug/slug` — the latter is how items saved
 * before the database existed (`pl_<slug>` ids) are recognised.
 */
export function sameItem(a: ItemRef, b: ItemRef): boolean {
  return a.placeId === b.placeId || (a.destinationSlug === b.destinationSlug && a.slug === b.slug);
}

export function dedupeItems(items: PlanItem[]): PlanItem[] {
  const out: PlanItem[] = [];
  for (const item of items) if (!out.some((o) => sameItem(o, item))) out.push(item);
  return out;
}

/** The name of the one list the "+" adds to, across cities. */
export const MY_PLACES = "My places";

/** The list "+" adds to: the newest plan not tied to a city (destinationSlug ""). Older city plans are left as they are. */
export function myPlacesPlan(plans: Plan[]): Plan | undefined {
  return [...plans].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).find((p) => p.destinationSlug === "");
}

export function findPlanWith(plans: Plan[], ref: ItemRef): Plan | undefined {
  return plans.find((p) => p.items.some((i) => sameItem(i, ref)));
}

const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

function sanitizeItem(raw: unknown): PlanItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isStr(r.placeId) || !isStr(r.slug) || !isStr(r.destinationSlug) || !isStr(r.name)) return null;
  if (typeof r.lat !== "number" || typeof r.lng !== "number" || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) return null;
  const item: PlanItem = {
    placeId: r.placeId,
    slug: r.slug,
    destinationSlug: r.destinationSlug,
    name: r.name,
    category: (isStr(r.category) ? r.category : "food") as PlanItem["category"],
    tone: r.tone === "blue" || r.tone === "violet" ? r.tone : "neutral",
    lat: r.lat,
    lng: r.lng,
  };
  if (isStr(r.note)) item.note = r.note.slice(0, MAX_NOTE);
  return item;
}

function sanitizePlan(raw: unknown, newId: () => string): Plan | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  // destinationSlug "" = a list across cities ("My places"); older plans belong to one city.
  if (!isStr(r.id) || !isStr(r.name) || typeof r.destinationSlug !== "string" || !Array.isArray(r.items)) return null;
  const stamp = new Date().toISOString();
  const plan: Plan = {
    id: isUuid(r.id) ? r.id : newId(),
    name: r.name.slice(0, MAX_NAME),
    destinationSlug: r.destinationSlug,
    items: dedupeItems(r.items.map(sanitizeItem).filter((i): i is PlanItem => i !== null)).slice(0, MAX_ITEMS),
    createdAt: isStr(r.createdAt) ? r.createdAt : stamp,
    updatedAt: isStr(r.updatedAt) ? r.updatedAt : stamp,
  };
  if (isStr(r.shareToken)) plan.shareToken = r.shareToken;
  return plan;
}

/**
 * Reads stored state from either storage version, defensively: anything malformed is dropped.
 * v1 plans had 8-character ids (server plans are UUIDs), so those get a fresh UUID; duplicate
 * stops (the same place saved twice under a legacy and a database id) are collapsed.
 */
export function parseState(raw: unknown, newId: () => string): State {
  if (!raw || typeof raw !== "object") return EMPTY_STATE;
  const r = raw as Record<string, unknown>;
  const plans = (Array.isArray(r.plans) ? r.plans : [])
    .map((p) => sanitizePlan(p, newId))
    .filter((p): p is Plan => p !== null)
    .slice(0, MAX_PLANS);
  const deleted = Array.isArray(r.deleted) ? r.deleted.filter((d): d is string => typeof d === "string" && isUuid(d)).slice(0, 100) : [];
  return { guestId: isStr(r.guestId) ? r.guestId : null, plans, deleted };
}

/**
 * Folds the server's plans into local state. Last write wins per plan, by `updatedAt`:
 * - server newer or equal: take the server's version (name, resolved stops, share token), keeping
 *   the local colour tone of stops we already had;
 * - local newer (edited while the request was in flight): keep local, take only the share token;
 * - on the server only (e.g. localStorage was cleared): add it, unless it was deleted here;
 * - local only: keep (the next sync uploads it).
 */
export function mergeServerPlans(state: State, serverPlans: Plan[]): State {
  const deleted = new Set(state.deleted);
  const serverById = new Map(serverPlans.map((p) => [p.id, p]));
  const localIds = new Set(state.plans.map((p) => p.id));

  const merged = state.plans.map((local): Plan => {
    const server = serverById.get(local.id);
    if (!server) return local;
    if (server.updatedAt < local.updatedAt) return server.shareToken ? { ...local, shareToken: server.shareToken } : local;
    const items = server.items.map((si) => {
      const had = local.items.find((li) => sameItem(li, si));
      return had ? { ...si, tone: had.tone } : si;
    });
    return { ...server, createdAt: local.createdAt, items };
  });

  const restored = serverPlans
    .filter((p) => !localIds.has(p.id) && !deleted.has(p.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { ...state, plans: [...merged, ...restored] };
}

export function reorder<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Sum of straight-line legs, in km. */
export function totalDistanceKm(items: { lat: number; lng: number }[]): number {
  let total = 0;
  for (let i = 1; i < items.length; i++) total += distanceKm(items[i - 1], items[i]);
  return total;
}

/** "Open route part 2 of 3 (stops 11–21)" for long plans; `routeUrls` parts overlap by one stop. */
export function routePartLabel(index: number, parts: number, stopCount: number): string {
  if (parts === 1) return stopCount === 1 ? "Navigate in Google Maps" : "Open route in Google Maps";
  const first = index * 10 + 1;
  const last = Math.min(first + 10, stopCount);
  return `Open route part ${index + 1} of ${parts} (stops ${first}–${last})`;
}
