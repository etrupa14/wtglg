"use server";

import { requireCanAnywhere } from "@/lib/auth/session";
import { expandMapsLink } from "@/lib/maps-links";
import { createRateLimiter } from "@/lib/rate-limit";
import { nameFromMapsUrl, parseLatLng } from "./coordinates";

/** Per staff member; each call may follow a short link through Google's redirects. */
const resolveLimiter = createRateLimiter({ windowMs: 60 * 60 * 1000, max: 300 });

export type MapsLinkInfo = { ok: true; lat: number | null; lng: number | null; name: string | null } | { ok: false };

/**
 * What the Location box's link points at: expands a short share link (maps.app.goo.gl, ...) on the server, then reads
 * the pin and, for a /maps/place/<Name>/ link, the place name. Read-only; the form uses it for the pin preview and
 * the "Use name from Google Maps" offer. Saving expands the link again on its own.
 */
export async function readMapsLink(text: string): Promise<MapsLinkInfo> {
  const staff = await requireCanAnywhere("place.edit");
  if (typeof text !== "string" || !text.trim() || text.length > 2000) return { ok: false };
  if (!resolveLimiter.allow(staff.id)) return { ok: false };
  const expanded = await expandMapsLink(text);
  const pin = parseLatLng(expanded);
  return { ok: true, lat: pin?.lat ?? null, lng: pin?.lng ?? null, name: nameFromMapsUrl(expanded) };
}
