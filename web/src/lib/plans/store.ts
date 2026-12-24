"use client";

/**
 * Guest plans, kept in this browser (localStorage) until the backend exists.
 * A random guest id is created on first use so plans can later be moved to the server
 * and claimed by an account. Each plan item keeps a small snapshot of the place, so a
 * plan renders without fetching anything.
 */
import { useSyncExternalStore } from "react";
import type { CategorySlug, PhotoTone } from "../types";

export type PlanItem = {
  placeId: string;
  slug: string;
  destinationSlug: string;
  name: string;
  category: CategorySlug;
  tone: PhotoTone;
  lat: number;
  lng: number;
};

export type Plan = {
  id: string;
  name: string;
  destinationSlug: string;
  items: PlanItem[];
  createdAt: string;
  updatedAt: string;
};

type State = { guestId: string | null; plans: Plan[] };

const KEY = "wtglg.v1";
const EMPTY: State = { guestId: null, plans: [] };
const listeners = new Set<() => void>();

let cachedRaw: string | null | undefined;
let cachedState: State = EMPTY;

function read(): State {
  const raw = window.localStorage.getItem(KEY);
  if (raw === cachedRaw) return cachedState;
  cachedRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as State) : EMPTY;
    cachedState = { guestId: parsed.guestId ?? null, plans: Array.isArray(parsed.plans) ? parsed.plans : [] };
  } catch {
    cachedState = EMPTY;
  }
  return cachedState;
}

function write(next: State) {
  window.localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

function update(fn: (s: State) => State) {
  const current = read();
  const next = fn({ ...current, guestId: current.guestId ?? crypto.randomUUID() });
  write(next);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** All plans, newest first. Empty during server render and the first client render. */
export function usePlans(): Plan[] {
  const state = useSyncExternalStore(subscribe, read, () => EMPTY);
  return state.plans;
}

/** False on the server and during hydration; true once plans have been read from this browser. */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

const now = () => new Date().toISOString();
const sortByRecent = (plans: Plan[]) => [...plans].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

export function planForDestination(plans: Plan[], destinationSlug: string): Plan | undefined {
  return sortByRecent(plans).find((p) => p.destinationSlug === destinationSlug);
}

export function createPlan(name: string, destinationSlug: string, items: PlanItem[] = []): Plan {
  const plan: Plan = { id: crypto.randomUUID().slice(0, 8), name, destinationSlug, items, createdAt: now(), updatedAt: now() };
  update((s) => ({ ...s, plans: [plan, ...s.plans] }));
  return plan;
}

function patchPlan(id: string, fn: (p: Plan) => Plan) {
  update((s) => ({ ...s, plans: s.plans.map((p) => (p.id === id ? { ...fn(p), updatedAt: now() } : p)) }));
}

/** Adds the place to the latest plan for its destination, creating "<Destination> trip" if there is none. */
export function addToPlan(item: PlanItem, destinationName: string): Plan {
  const existing = planForDestination(read().plans, item.destinationSlug);
  if (!existing) return createPlan(`${destinationName} trip`, item.destinationSlug, [item]);
  if (!existing.items.some((i) => i.placeId === item.placeId)) {
    patchPlan(existing.id, (p) => ({ ...p, items: [...p.items, item] }));
  }
  return existing;
}

export function removeFromPlan(planId: string, placeId: string) {
  patchPlan(planId, (p) => ({ ...p, items: p.items.filter((i) => i.placeId !== placeId) }));
}

export function moveItem(planId: string, index: number, delta: -1 | 1) {
  patchPlan(planId, (p) => {
    const target = index + delta;
    if (target < 0 || target >= p.items.length) return p;
    const items = [...p.items];
    [items[index], items[target]] = [items[target], items[index]];
    return { ...p, items };
  });
}

export function renamePlan(planId: string, name: string) {
  patchPlan(planId, (p) => ({ ...p, name: name.trim() || p.name }));
}

export function deletePlan(planId: string) {
  update((s) => ({ ...s, plans: s.plans.filter((p) => p.id !== planId) }));
}

export function isInAnyPlan(plans: Plan[], placeId: string): Plan | undefined {
  return plans.find((p) => p.items.some((i) => i.placeId === placeId));
}

/** A link anyone can open to view and copy the plan; the stops travel in the URL. */
export function shareUrl(plan: Plan, origin: string): string {
  const params = new URLSearchParams({
    name: plan.name,
    stops: plan.items.map((i) => `${i.destinationSlug}/${i.slug}`).join(","),
  });
  return `${origin}/plans/shared?${params}`;
}
