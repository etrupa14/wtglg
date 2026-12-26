"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { placeIdentifiers, places } from "@/db/schema";
import { requireStaff } from "@/lib/auth/session";
import { FACEBOOK_FETCH_OFF, facebookFetchEnabled } from "@/lib/feature-flags";
import { canEditPlace } from "@/lib/permissions";
import { createRateLimiter } from "@/lib/rate-limit";
import { FETCH_MESSAGES, fetchPage, parsePageLink } from "@/lib/imports/facebook";
import { prefillFromPage, type Prefill } from "./add-flow";

const refetchLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 30 });

export type Refetch = { ok: true; prefill: Prefill } | { ok: false; message: string };

/**
 * Reads the place's Facebook page again and returns its current public details for the edit form.
 * Nothing is saved here: staff review the filled-in form and press Save. Off unless FACEBOOK_FETCH_ENABLED=true.
 */
export async function refetchFromFacebook(placeId: string): Promise<Refetch> {
  const staff = await requireStaff();
  if (!facebookFetchEnabled()) return { ok: false, message: FACEBOOK_FETCH_OFF };
  const [place] = await db.select({ destinationId: places.destinationId, status: places.status, createdById: places.createdById }).from(places).where(eq(places.id, placeId)).limit(1);
  if (!place || !canEditPlace(staff, place)) return { ok: false, message: "You can't edit this place." };

  const [id] = await db
    .select({ value: placeIdentifiers.valueNormalized })
    .from(placeIdentifiers)
    .where(and(eq(placeIdentifiers.placeId, placeId), eq(placeIdentifiers.kind, "facebook_url")))
    .limit(1);
  if (!id) return { ok: false, message: "This place has no Facebook page link." };

  const link = parsePageLink(/^https?:\/\//i.test(id.value) ? id.value : `https://${id.value}`);
  if (!link.ok) return { ok: false, message: "The saved Facebook link isn't a page link." };
  if (!refetchLimiter.allow(staff.id)) return { ok: false, message: "Too many refetches in the last hour. Try again later." };

  const result = await fetchPage({ ref: link.ref, pageUrl: link.pageUrl });
  if (!result.ok) return { ok: false, message: FETCH_MESSAGES[result.code] };
  const prefill = prefillFromPage(result.page);
  return prefill.fromFacebook.length ? { ok: true, prefill } : { ok: false, message: "Facebook returned no details for this page." };
}
