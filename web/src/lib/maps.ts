/** Google Maps URL builders (no API key needed) and distance helpers. */

export type LatLng = { lat: number; lng: number };

const coord = (p: LatLng) => `${p.lat},${p.lng}`;

/** Opens Google Maps directions to one place, from the visitor's current location. */
export function directionsUrl(to: LatLng): string {
  const params = new URLSearchParams({ api: "1", destination: coord(to) });
  return `https://www.google.com/maps/dir/?${params}`;
}

/** Google Maps accepts at most this many waypoints between origin and destination. */
export const MAX_WAYPOINTS = 9;

/**
 * One URL per leg of a route through the stops, in order.
 * A route longer than origin + 9 waypoints + destination is split; each part starts where the last ended.
 */
export function routeUrls(stops: LatLng[]): string[] {
  if (stops.length === 0) return [];
  if (stops.length === 1) return [directionsUrl(stops[0])];

  const perPart = MAX_WAYPOINTS + 2;
  const urls: string[] = [];
  for (let start = 0; start < stops.length - 1; start += perPart - 1) {
    const part = stops.slice(start, start + perPart);
    const params = new URLSearchParams({
      api: "1",
      origin: coord(part[0]),
      destination: coord(part[part.length - 1]),
    });
    const waypoints = part.slice(1, -1);
    if (waypoints.length) params.set("waypoints", waypoints.map(coord).join("|"));
    urls.push(`https://www.google.com/maps/dir/?${params}`);
  }
  return urls;
}

/** Straight-line distance in kilometres (haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** Straight-line walking pace (km/h) and the distance past which we suggest driving. */
export const WALK_KMH = 5;
export const DRIVE_KMH = 20;
export const WALK_MAX_KM = 1.5;

/**
 * A rough travel estimate from the straight-line distance, always marked "~": real routes are longer. Walking up to
 * 1.5 km at 5 km/h, then driving at a city-traffic 20 km/h. "~600 m · ~8 min walk", "~4.2 km · ~13 min drive".
 */
export function travelEstimate(km: number): { distance: string; time: string; mode: "walk" | "drive" } {
  const walk = km <= WALK_MAX_KM;
  const minutes = Math.max(1, Math.round((km / (walk ? WALK_KMH : DRIVE_KMH)) * 60));
  return { distance: `~${formatDistance(km)}`, time: `~${minutes} min ${walk ? "walk" : "drive"}`, mode: walk ? "walk" : "drive" };
}
