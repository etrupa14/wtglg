/**
 * Reads a pasted coordinate pair: "9.7869, 126.1563" (what Google Maps copies), "9.7869 126.1563",
 * or a Google Maps URL containing "@9.7869,126.1563". Returns null unless both numbers are in range.
 * Shared by the form (client) and the server actions, so both agree.
 */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const input = text.trim();
  const num = "(-?\\d{1,3}(?:\\.\\d+)?)";
  const match = input.match(new RegExp(`^${num}\\s*[,;\\s]\\s*${num}$`)) ?? input.match(new RegExp(`@${num},${num}`));
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
  return { lat, lng };
}

/** If `lat` holds a pasted pair and `lng` is empty, split it. Otherwise leave the values alone. */
export function splitPastedCoordinates<T extends { lat?: unknown; lng?: unknown }>(raw: T): T {
  if (typeof raw.lat !== "string" || (typeof raw.lng === "string" && raw.lng.trim() !== "")) return raw;
  const pair = parseLatLng(raw.lat);
  return pair ? { ...raw, lat: String(pair.lat), lng: String(pair.lng) } : raw;
}
