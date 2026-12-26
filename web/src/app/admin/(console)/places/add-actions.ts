"use server";

import { requireCanAnywhere } from "@/lib/auth/session";
import { facebookFetchEnabled } from "@/lib/feature-flags";
import { can } from "@/lib/permissions";
import { createRateLimiter } from "@/lib/rate-limit";
import { fetchPage } from "@/lib/imports/facebook";
import { prefillFromPage, type Prefill } from "./add-flow";
import { checkPageLink } from "./page-link";
import { placeByFacebookIdentifier } from "./queries";

/** Per staff member, process-local like the other limiters; Meta has its own limits on top. */
const fetchLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 30 });

export type PageCheck =
  | { status: "invalid"; message: string }
  | { status: "exists"; id: string; name: string; canOpen: boolean }
  | { status: "new"; pageUrl: string };

export type StartAdd = Exclude<PageCheck, { status: "new" }> | { status: "ready"; pageUrl: string; prefill: Prefill; fetched: boolean };

/**
 * The add form's optional Facebook page link, checked when staff leave the box: is it a business Page link,
 * and does that page already belong to a place? Read-only; nothing is fetched from Facebook.
 */
export async function checkFacebookPage(link: string): Promise<PageCheck> {
  const staff = await requireCanAnywhere("place.contribute");
  const checked = checkPageLink(link);
  if (!checked.ok) return { status: "invalid", message: checked.message };
  const existing = await placeByFacebookIdentifier(checked.identifier);
  if (existing) return { status: "exists", id: existing.id, name: existing.name, canOpen: can(staff, "place.edit", { destinationId: existing.destinationId }) };
  return { status: "new", pageUrl: checked.pageUrl };
}

/**
 * "Fill from Facebook" on the add form (only offered when FACEBOOK_FETCH_ENABLED=true): the same checks, then the
 * page's public details. A failed, unavailable or turned-off fetch is not an error: `fetched` is false and nothing is filled.
 */
export async function startAddPlace(link: string): Promise<StartAdd> {
  const checked = await checkFacebookPage(link);
  if (checked.status !== "new") return checked;
  const staff = await requireCanAnywhere("place.contribute");
  const ref = checkPageLink(link);
  const canFetch = ref.ok && facebookFetchEnabled() && fetchLimiter.allow(staff.id);
  const result = canFetch ? await fetchPage({ ref: ref.ref, pageUrl: ref.pageUrl }) : null;
  const page = result?.ok ? result.page : null;
  return { status: "ready", pageUrl: checked.pageUrl, prefill: prefillFromPage(page), fetched: page !== null };
}
