import "server-only";
import { isShortMapsLink } from "@/lib/submissions/location";

/**
 * Expands a shortened Google Maps share link (maps.app.goo.gl, goo.gl/maps, g.co, share.google) to the full
 * google.com/maps URL, which carries the pin. Redirects are followed by hand and only ever to an explicit list of Google hosts,
 * so a pasted link can't make the server call anything else. No body is read. Anything else is returned as is.
 */
const ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "g.co",
  "share.google",
  "google.com",
  "www.google.com",
  "maps.google.com",
  "consent.google.com",
  "google.com.ph",
  "www.google.com.ph",
  "maps.google.com.ph",
]);
const MAX_HOPS = 5;
const TIMEOUT_MS = 5000;

export async function expandMapsLink(raw: string): Promise<string> {
  const input = raw.trim();
  if (!isShortMapsLink(input)) return input;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return input;
  }
  const deadline = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname.toLowerCase())) return input;
      // Google's consent interstitial carries the real address in ?continue=.
      if (/^consent\.google\./i.test(url.hostname) && url.searchParams.get("continue")) {
        url = new URL(url.searchParams.get("continue")!);
        continue;
      }
      if (!isShortMapsLink(url.href)) return url.href;
      const res = await fetch(url, { method: "GET", redirect: "manual", signal: deadline, headers: { "user-agent": "Mozilla/5.0 (compatible; wtggrlg)" } });
      await res.body?.cancel();
      const next = res.headers.get("location");
      if (res.status < 300 || res.status >= 400 || !next) return input;
      url = new URL(next, url);
    }
  } catch {
    // Timeout or network error: fall through and let the normal "couldn't read that" message show.
  }
  return input;
}

/** Replaces a short link in the form's `location` field with the expanded address, in place. */
export async function expandLocationField(formData: FormData, field = "location"): Promise<void> {
  const value = formData.get(field);
  if (typeof value === "string" && isShortMapsLink(value)) formData.set(field, await expandMapsLink(value));
}
