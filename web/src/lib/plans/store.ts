"use client";

/**
 * Trip plans, offline-first.
 *
 * The browser (localStorage, key `wtglg.v2`) is where plans are edited, so everything is instant and
 * works offline. Every change is also synced to the server in the background (debounced, one request
 * in flight) through `syncPlansAction`, owned by the visitor's anonymous guest cookie. On load the
 * server's plans are merged in, last write wins per plan by `updatedAt` (see `mergeServerPlans`), so
 * a visitor on the same browser gets plans back even if localStorage was cleared. The first sync also
 * migrates legacy stops to real place ids and gives each plan its share token.
 *
 * Simplifications (on purpose): whole plans are synced, not diffs; there is no merge inside a plan
 * (the newer plan replaces the older one); a delete is remembered in `deleted` until it reaches the server.
 */
import { useSyncExternalStore } from "react";
import { syncPlansAction } from "@/app/plans/actions";
import {
  EMPTY_STATE,
  dedupeItems,
  findPlanWith,
  mergeServerPlans,
  parseState,
  reorder,
  sameItem,
  type ItemRef,
  type State,
} from "./model";
import { MAX_ITEMS, MAX_NAME, MAX_NOTE, type Plan, type PlanInput, type PlanItem, type SyncResult } from "./types";

export type { Plan, PlanItem } from "./types";
export { sameItem } from "./model";

const KEY = "wtglg.v2";
const LEGACY_KEY = "wtglg.v1";
const SYNC_DELAY_MS = 1500;
const RETRY_MS = 30_000;
const listeners = new Set<() => void>();

// ---------------------------------------------------------------- storage

let cachedSig: string | null | undefined;
let cachedState: State = EMPTY_STATE;

function readRaw(): { sig: string | null; json: string | null; migrated: boolean } {
  const v2 = window.localStorage.getItem(KEY);
  if (v2 !== null) return { sig: v2, json: v2, migrated: false };
  const v1 = window.localStorage.getItem(LEGACY_KEY);
  return { sig: v1 === null ? null : `v1:${v1}`, json: v1, migrated: v1 !== null };
}

function read(): State {
  const { sig, json } = readRaw();
  if (sig === cachedSig) return cachedState;
  cachedSig = sig;
  try {
    cachedState = json ? parseState(JSON.parse(json), () => crypto.randomUUID()) : EMPTY_STATE;
  } catch {
    cachedState = EMPTY_STATE;
  }
  return cachedState;
}

function write(next: State) {
  window.localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

/** A local edit: persist, notify, and queue a background sync. */
function update(fn: (s: State) => State) {
  const current = read();
  write(fn({ ...current, guestId: current.guestId ?? crypto.randomUUID() }));
  scheduleSync();
}

// ---------------------------------------------------------------- sync

export type SyncStatus = { /** The first sync after load has finished (or failed). */ ready: boolean; /** The last sync failed; plans are safe on this device and will retry. */ error: boolean };
let status: SyncStatus = { ready: false, error: false };
const statusListeners = new Set<() => void>();
function setStatus(next: SyncStatus) {
  if (next.ready === status.ready && next.error === status.error) return;
  status = next;
  statusListeners.forEach((l) => l());
}

let timer: ReturnType<typeof setTimeout> | undefined;
let current: Promise<boolean> | null = null;
let again = false;

function scheduleSync(delay = SYNC_DELAY_MS) {
  if (typeof window === "undefined") return;
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), delay);
}

const toInput = (p: Plan): PlanInput => ({
  id: p.id,
  name: p.name,
  destinationSlug: p.destinationSlug,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
  items: p.items.map((i) => ({ placeId: i.placeId, slug: i.slug, destinationSlug: i.destinationSlug, ...(i.note ? { note: i.note } : {}) })),
});

function apply(sent: State, res: Extract<SyncResult, { ok: true }>) {
  const cur = read();
  let next = mergeServerPlans(cur, res.plans);
  next = { ...next, deleted: cur.deleted.filter((id) => !sent.deleted.includes(id)) };
  if (res.rejected.length) {
    // Those ids belong to another visitor (e.g. the guest cookie was lost). Re-id and upload again.
    const rejected = new Set(res.rejected);
    next = { ...next, plans: next.plans.map((p) => (rejected.has(p.id) ? { ...p, id: crypto.randomUUID(), shareToken: undefined } : p)) };
    again = true;
  }
  if (JSON.stringify(next) !== JSON.stringify(cur)) write(next);
}

function flush(): Promise<boolean> {
  if (current) {
    again = true;
    return current;
  }
  const sent = read();
  current = (async () => {
    try {
      const res = await syncPlansAction({ plans: sent.plans.map(toInput), deleted: sent.deleted });
      if (!res.ok) throw new Error(res.reason);
      apply(sent, res);
      setStatus({ ready: true, error: false });
      return true;
    } catch {
      setStatus({ ready: true, error: true });
      scheduleSync(RETRY_MS);
      return false;
    } finally {
      current = null;
      if (again) {
        again = false;
        scheduleSync(0);
      }
    }
  })();
  return current;
}

/** Syncs now (e.g. before sharing) and resolves true when the server has the latest. */
export async function syncNow(): Promise<boolean> {
  clearTimeout(timer);
  if (current) await current;
  return flush();
}

let started = false;
function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  // Persist a v1 -> v2 migration once, so migrated plan ids stay stable.
  if (readRaw().migrated) write(read());
  window.addEventListener("online", () => scheduleSync(0));
  scheduleSync(0);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  start();
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function subscribeStatus(listener: () => void) {
  statusListeners.add(listener);
  start();
  return () => void statusListeners.delete(listener);
}

// ---------------------------------------------------------------- hooks

/** All plans. Empty during server render and the first client render. */
export function usePlans(): Plan[] {
  return useSyncExternalStore(subscribe, () => read().plans, () => EMPTY_STATE.plans);
}

/** False on the server and during hydration; true once plans have been read from this browser. */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

const SERVER_STATUS: SyncStatus = { ready: false, error: false };
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeStatus, () => status, () => SERVER_STATUS);
}

// ---------------------------------------------------------------- actions

const now = () => new Date().toISOString();
const sortByRecent = (plans: Plan[]) => [...plans].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

export function planForDestination(plans: Plan[], destinationSlug: string): Plan | undefined {
  return sortByRecent(plans).find((p) => p.destinationSlug === destinationSlug);
}

export function createPlan(name: string, destinationSlug: string, items: PlanItem[] = []): Plan {
  const plan: Plan = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, MAX_NAME) || "My plan",
    destinationSlug,
    items: dedupeItems(items).slice(0, MAX_ITEMS),
    createdAt: now(),
    updatedAt: now(),
  };
  update((s) => ({ ...s, plans: [plan, ...s.plans] }));
  return plan;
}

function patchPlan(id: string, fn: (p: Plan) => Plan) {
  update((s) => ({ ...s, plans: s.plans.map((p) => (p.id === id ? { ...fn(p), updatedAt: now() } : p)) }));
}

/**
 * Adds the place to the latest plan for its destination, creating "<Destination> trip" if there is none.
 * A place already in that plan isn't added twice; a legacy (`pl_*`) copy is upgraded to the database id.
 * Returns the plan as it is now (check `items` to see whether the place made it in; plans hold up to 50 stops).
 */
export function addToPlan(item: PlanItem, destinationName: string): Plan {
  const existing = planForDestination(read().plans, item.destinationSlug);
  if (!existing) return createPlan(`${destinationName} trip`, item.destinationSlug, [item]);
  const at = existing.items.findIndex((i) => sameItem(i, item));
  if (at >= 0) {
    if (existing.items[at].placeId !== item.placeId) {
      patchPlan(existing.id, (p) => ({ ...p, items: p.items.map((i, idx) => (idx === at ? { ...item, note: i.note } : i)) }));
    }
  } else if (existing.items.length < MAX_ITEMS) {
    patchPlan(existing.id, (p) => ({ ...p, items: [...p.items, item] }));
  }
  return read().plans.find((p) => p.id === existing.id) ?? existing;
}

/** Takes the place (matched by id or destination/slug) out of the plan. */
export function removeFromPlan(planId: string, ref: ItemRef) {
  patchPlan(planId, (p) => ({ ...p, items: p.items.filter((i) => !sameItem(i, ref)) }));
}

export function moveItem(planId: string, index: number, delta: -1 | 1) {
  patchPlan(planId, (p) => ({ ...p, items: reorder(p.items, index, index + delta) }));
}

/** Drag and drop: moves the stop at `from` to position `to`. */
export function reorderItems(planId: string, from: number, to: number) {
  patchPlan(planId, (p) => ({ ...p, items: reorder(p.items, from, to) }));
}

export function setNote(planId: string, ref: ItemRef, note: string) {
  const text = note.trim().slice(0, MAX_NOTE);
  patchPlan(planId, (p) => ({
    ...p,
    items: p.items.map((i) => {
      if (!sameItem(i, ref)) return i;
      const next: PlanItem = { ...i, note: text };
      if (!text) delete next.note;
      return next;
    }),
  }));
}

export function renamePlan(planId: string, name: string) {
  patchPlan(planId, (p) => ({ ...p, name: name.trim().slice(0, MAX_NAME) || p.name }));
}

export function deletePlan(planId: string) {
  update((s) => ({ ...s, plans: s.plans.filter((p) => p.id !== planId), deleted: [...new Set([...s.deleted, planId])] }));
}

/** The plan holding this place (by database id, or destination/slug for legacy stops), if any. */
export function isInAnyPlan(plans: Plan[], ref: ItemRef): Plan | undefined {
  return findPlanWith(plans, ref);
}

/** The link to share: `/p/<token>` once the server has the plan, else the older query-string link. */
export function shareUrl(plan: Plan, origin: string): string {
  if (plan.shareToken) return `${origin}/p/${plan.shareToken}`;
  const params = new URLSearchParams({
    name: plan.name,
    stops: plan.items.map((i) => `${i.destinationSlug}/${i.slug}`).join(","),
  });
  return `${origin}/plans/shared?${params}`;
}

/** Makes sure the server has the latest version of the plan and returns its share URL (the long link if offline). */
export async function ensureShareUrl(planId: string, origin: string): Promise<{ url: string; synced: boolean }> {
  const synced = await syncNow();
  const plan = read().plans.find((p) => p.id === planId);
  return { url: plan ? shareUrl(plan, origin) : origin, synced };
}
