import type { CategorySlug, PhotoTone } from "../types";

/** A stop in a plan: a small snapshot of the place, so a plan renders without fetching anything. */
export type PlanItem = {
  /** The place's database id. Items saved before the database existed carry `pl_<slug>` until the first sync. */
  placeId: string;
  slug: string;
  destinationSlug: string;
  name: string;
  category: CategorySlug;
  tone: PhotoTone;
  lat: number;
  lng: number;
  /** The visitor's own note for this stop. */
  note?: string;
};

export type Plan = {
  /** A UUID: the same id in this browser and on the server. */
  id: string;
  name: string;
  destinationSlug: string;
  items: PlanItem[];
  createdAt: string;
  updatedAt: string;
  /** Set by the server on first sync; the share link is `/p/<shareToken>`. */
  shareToken?: string;
};

/** What the browser tells the server about a plan. The server rebuilds snapshots from its own data. */
export type PlanInput = {
  id: string;
  name: string;
  destinationSlug: string;
  createdAt: string;
  updatedAt: string;
  items: { placeId: string; slug: string; destinationSlug: string; note?: string }[];
};

export type SyncResult =
  | {
      ok: true;
      /** All of this visitor's plans on the server after the merge. */
      plans: Plan[];
      /** Plan ids the server would not take (they belong to another visitor); the client re-ids them. */
      rejected: string[];
    }
  | { ok: false; reason: "limited" | "invalid" };

export type SharedPlan = {
  name: string;
  destinationSlug: string;
  destinationName: string | null;
  items: PlanItem[];
};

export const MAX_PLANS = 50;
export const MAX_ITEMS = 50;
export const MAX_NAME = 80;
export const MAX_NOTE = 280;
