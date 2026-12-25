"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { ensureGuest, getGuestId, touchGuest } from "@/lib/guests/session";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { RateLimitedError, deletePlan, listPlans, syncPlans } from "@/lib/plans/server";
import { MAX_PLANS, type SyncResult } from "@/lib/plans/types";

// Creating a guest row costs a database write; one address can't mint guests without limit.
const newGuestLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: 20 });

const inputSchema = z.object({
  plans: z.array(z.unknown()).max(MAX_PLANS),
  deleted: z.array(z.string()).max(100),
});

/**
 * One round trip keeps the browser and server plans in step: deletes the plans removed here, upserts
 * the rest (last write wins), and returns what the server now holds. The guest comes from the cookie.
 * With nothing to write it only reads, and never creates a guest for a visitor who has no plans.
 */
export async function syncPlansAction(input: unknown): Promise<SyncResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { plans, deleted } = parsed.data;

  try {
    if (!plans.length && !deleted.length) {
      const guestId = await getGuestId();
      if (!guestId) return { ok: true, plans: [], rejected: [] };
      await touchGuest(guestId); // viewing plans counts as activity for the retention purge
      return { ok: true, plans: await listPlans(guestId), rejected: [] };
    }

    let guestId = await getGuestId();
    if (!guestId) {
      if (!newGuestLimiter.allow(clientIp(await headers()))) return { ok: false, reason: "limited" };
      guestId = await ensureGuest();
    }
    for (const id of deleted) await deletePlan(guestId, id);
    const result = await syncPlans(guestId, plans);
    return { ok: true, ...result };
  } catch (e) {
    if (e instanceof RateLimitedError) return { ok: false, reason: "limited" };
    throw e;
  }
}
