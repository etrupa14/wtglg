/** Reads a pin from what visitors actually paste: "9.78, 126.15" or a Google Maps link. Pure, no I/O. */

export type LatLng = { lat: number; lng: number };

/** Loose box around the Philippines; keeps typos and foreign pins out of the queue. */
export const PH_BOUNDS = { minLat: 4.5, maxLat: 21.5, minLng: 116, maxLng: 127.5 } as const;

export function inPhilippines(p: LatLng): boolean {
  return p.lat >= PH_BOUNDS.minLat && p.lat <= PH_BOUNDS.maxLat && p.lng >= PH_BOUNDS.minLng && p.lng <= PH_BOUNDS.maxLng;
}

const NUM = "-?\\d{1,3}(?:\\.\\d+)?";
const PAIR = new RegExp(`^\\s*(${NUM})\\s*[,;\\s]\\s*(${NUM})\\s*$`);
const PIN_IN_DATA = new RegExp(`!3d(${NUM})!4d(${NUM})`); // the place pin of a /maps/place/ URL
const AT_VIEWPORT = new RegExp(`@(${NUM}),(${NUM})`); // the map centre
const QUERY_KEYS = ["q", "ll", "query", "destination", "center", "daddr", "saddr"];

const SHORT_HOSTS = /^(?:maps\.app\.goo\.gl|goo\.gl|g\.co|share\.google)$/i;

function valid(lat: number, lng: number): LatLng | null {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

function fromPair(text: string): LatLng | null {
  const m = PAIR.exec(text);
  return m ? valid(Number(m[1]), Number(m[2])) : null;
}

function tryUrl(raw: string): URL | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

/** A shortened Google Maps link: it only redirects, so the pin can't be read without fetching it. */
export function isShortMapsLink(raw: string): boolean {
  const url = tryUrl(raw);
  return !!url && SHORT_HOSTS.test(url.hostname);
}

/** Latitude/longitude from "lat, lng" text or a google.com/maps (or maps.google.com) link; null when none is found. */
export function parseLocation(raw: string): LatLng | null {
  const direct = fromPair(raw);
  if (direct) return direct;

  const url = tryUrl(raw);
  if (!url || !/(^|\.)google\.[a-z.]+$/i.test(url.hostname)) return null;

  let decoded = url.pathname + url.search + url.hash;
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Malformed escapes: read it as typed.
  }
  decoded = decoded.replace(/\+/g, " ");
  const pin = PIN_IN_DATA.exec(decoded);
  if (pin) return valid(Number(pin[1]), Number(pin[2]));
  for (const key of QUERY_KEYS) {
    const value = url.searchParams.get(key);
    const found = value ? fromPair(value) : null;
    if (found) return found;
  }
  const at = AT_VIEWPORT.exec(decoded);
  return at ? valid(Number(at[1]), Number(at[2])) : null;
}

/** Opens the pin in Google Maps (no API key needed). */
export function mapsPinUrl(p: LatLng): string {
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `${p.lat},${p.lng}` })}`;
}
