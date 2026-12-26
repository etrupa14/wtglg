import { parseLocation } from "@/lib/submissions/location";

/**
 * Reads a pasted coordinate pair or a full Google Maps link; null when there is no pin in it. The same reader as the visitor
 * form, so both save the same spot. A place link holds two: the place's own pin ("!3d…!4d…") and the map centre
 * ("@…"), which can be a street away. The pin wins.
 * Shared by the form (client) and the server actions, so both agree.
 */
export const parseLatLng = (text: string): { lat: number; lng: number } | null => parseLocation(text);

/** If `lat` holds a pasted pair and `lng` is empty, split it. Otherwise leave the values alone. */
export function splitPastedCoordinates<T extends { lat?: unknown; lng?: unknown }>(raw: T): T {
  if (typeof raw.lat !== "string" || (typeof raw.lng === "string" && raw.lng.trim() !== "")) return raw;
  const pair = parseLatLng(raw.lat);
  return pair ? { ...raw, lat: String(pair.lat), lng: String(pair.lng) } : raw;
}

/** The single "Location" box: a pasted pair or Maps link becomes lat and lng (the form's own lat/lng win when present). */
export function applyLocationField<T extends { location?: unknown; lat?: unknown }>(raw: T): T {
  if (typeof raw.location !== "string" || (typeof raw.lat === "string" && raw.lat.trim() !== "")) return raw;
  const pair = parseLatLng(raw.location);
  return { ...raw, lat: pair ? String(pair.lat) : "", lng: pair ? String(pair.lng) : "" };
}

/**
 * The place name in a Google Maps place link: ".../maps/place/Yohannes+Cafe/@14.6,121.0,17z" -> "Yohannes Cafe".
 * Null for other links, and when the "name" is really a coordinate or address-less pin (".../place/9°47'N+126°09'E/").
 */
export function nameFromMapsUrl(text: string): string | null {
  const match = text.trim().match(/\/maps\/place\/([^/@?#]+)/i);
  if (!match) return null;
  let name: string;
  try {
    name = decodeURIComponent(match[1].replace(/\+/g, " "));
  } catch {
    return null;
  }
  name = name.replace(/\s+/g, " ").trim();
  if (!name || name.length > 120 || parseLatLng(name) || /°|^-?\d+(?:\.\d+)?\s*,/.test(name)) return null;
  return name;
}

/** Looks like a link someone pasted (as opposed to typed coordinates). */
export const looksLikeLink = (text: string) => /^(?:https?:\/\/|www\.|maps\.|goo\.gl|g\.co|share\.google)/i.test(text.trim());

/** Opens a pin in Google Maps (no API key needed). */
export const googleMapsPinUrl = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
