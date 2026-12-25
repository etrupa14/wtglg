"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { destinations } from "@/db/schema";
import { requireCanAnywhere, requireStaff } from "@/lib/auth/session";
import { errorCode } from "@/lib/log";
import { can } from "@/lib/permissions";
import { findMatches } from "@/lib/places";
import { createRateLimiter } from "@/lib/rate-limit";
import { FETCH_MESSAGES, LINK_MESSAGES, fetchPage, parsePageLink, type FacebookPageDetails } from "@/lib/imports/facebook";
import { FACEBOOK_FETCH_OFF, facebookFetchEnabled } from "@/lib/feature-flags";
import { ImportDuplicateUrlError, ImportError, ImportForbiddenError, ImportValidationError, createImport, findImportByUrl, normalizePostUrl, type ImportPlatform } from "@/lib/imports";
import { failed, type ActionState } from "../../_lib/form";
import { duplicateQuerySchema, type DuplicateQuery } from "../places/schemas";
import type { DuplicateCheck } from "../places/actions";

const PLACE_FIELDS = ["name", "destinationId", "categoryId", "pin", "area", "address", "description", "hours", "facebook", "instagram", "threads", "website", "phone"] as const;

// ---------------------------------------------------------------- live checks (read-only)

export type UrlCheck = {
  platform: ImportPlatform | null;
  earlier: { id: string; createdAt: string; places: { submissionId: string; name: string; status: string }[] } | null;
};

/** Called (debounced) while the link is pasted: the platform badge and whether this post was imported before. Nothing is fetched. */
export async function checkPostUrl(url: string): Promise<UrlCheck> {
  const staff = await requireCanAnywhere("import.create");
  const normalized = typeof url === "string" ? normalizePostUrl(url) : null;
  if (!normalized) return { platform: null, earlier: null };
  const found = await findImportByUrl(staff, normalized.url);
  return {
    platform: normalized.platform,
    earlier: found ? { id: found.id, createdAt: found.createdAt.toISOString(), places: found.places.map((p) => ({ submissionId: p.submissionId, name: p.name, status: p.status })) } : null,
  };
}

/** Called (debounced) per place block. Same answer as the places form; names of existing places only. */
export async function checkImportDuplicates(query: DuplicateQuery): Promise<DuplicateCheck> {
  const staff = await requireCanAnywhere("import.create");
  const parsed = duplicateQuerySchema.safeParse(query);
  if (!parsed.success) return { ok: false };
  const { facebook, instagram, threads, googlePlaceId, phone, website, excludePlaceId, ...rest } = parsed.data;
  const matches = await findMatches({ ...rest, excludePlaceId, identifierFields: { facebook, instagram, threads, googlePlaceId, phone, website } }, { limit: 6 });
  const ids = [...new Set(matches.map((m) => m.place.destinationId))];
  const dests = ids.length ? await db.select({ id: destinations.id, name: destinations.name }).from(destinations).where(inArray(destinations.id, ids)) : [];
  const names = new Map(dests.map((d) => [d.id, d.name]));
  return {
    ok: true,
    matches: matches.map((m) => ({
      id: m.place.id,
      name: m.place.name,
      status: m.place.status,
      address: m.place.address,
      destinationName: names.get(m.place.destinationId) ?? "",
      score: m.score,
      reasons: m.reasons,
      sameIdentifier: m.reasons.some((r) => r.startsWith("Same ")),
      canOpen: can(staff, "place.edit", { destinationId: m.place.destinationId }),
    })),
  };
}

// ---------------------------------------------------------------- Facebook page prefill

/** Per staff member, process-local like the other limiters; Meta has its own limits on top. */
const fetchLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 30 });

export type FacebookFetch = { ok: true; page: FacebookPageDetails } | { ok: false; message: string };

/**
 * "Fetch details from Facebook": public details of a business Page through Meta's Graph API, to prefill the form.
 * Staff review and edit everything. Personal profiles, groups and posts are refused; photos are never requested.
 */
export async function fetchFacebookDetails(link: string): Promise<FacebookFetch> {
  const staff = await requireCanAnywhere("import.create");
  if (!facebookFetchEnabled()) return { ok: false, message: FACEBOOK_FETCH_OFF };
  const parsed = parsePageLink(typeof link === "string" ? link : "");
  if (!parsed.ok) return { ok: false, message: LINK_MESSAGES[parsed.reason] };
  if (!fetchLimiter.allow(staff.id)) return { ok: false, message: FETCH_MESSAGES.rate_limited };
  const result = await fetchPage(parsed);
  return result.ok ? result : { ok: false, message: FETCH_MESSAGES[result.code] };
}

// ---------------------------------------------------------------- create

/** Place blocks arrive as `p<key>_<field>`; keys are stable per block, not positions (blocks can be removed). */
function placeBlocks(formData: FormData) {
  const keys = new Set<number>();
  for (const name of formData.keys()) {
    const m = /^p(\d{1,4})_/.exec(name);
    if (m) keys.add(Number(m[1]));
  }
  const ordered = [...keys].sort((a, b) => a - b);
  const places = ordered.map((key) => {
    const place: Record<string, string> = {};
    for (const f of PLACE_FIELDS) {
      const v = formData.get(`p${key}_${f}`);
      place[f] = typeof v === "string" ? v : "";
    }
    return place;
  });
  return { ordered, places };
}

export async function createImportAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requireStaff();
  const url = formData.get("url");
  const { ordered, places } = placeBlocks(formData);

  let sent: number;
  try {
    const result = await createImport(staff, {
      url: typeof url === "string" ? url : "",
      places: places as never,
      allowDuplicateUrl: formData.get("importAnyway") === "on",
    });
    sent = result.submissionIds.length;
  } catch (err) {
    if (err instanceof ImportValidationError) {
      const fieldErrors: Record<string, string> = {};
      for (const [key, message] of Object.entries(err.fieldErrors)) {
        const m = /^places\.(\d+)\.(\w+)$/.exec(key);
        fieldErrors[m ? `p${ordered[Number(m[1])]}_${m[2]}` : key] = message;
      }
      return failed("Fix the highlighted fields.", formData, fieldErrors);
    }
    if (err instanceof ImportDuplicateUrlError) return failed(err.message, formData, { url: "Already imported. Tick “Import anyway” to add more places from this post." });
    if (err instanceof ImportForbiddenError || err instanceof ImportError) return failed(err.message, formData);
    console.error("[imports] create failed:", errorCode(err));
    return failed("Something went wrong. Nothing was saved; try again.", formData);
  }
  revalidatePath("/admin/imports");
  revalidatePath("/admin/queue");
  redirect(`/admin/imports?sent=${sent}`);
}
