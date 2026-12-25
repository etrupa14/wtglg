/**
 * The link to the public post a staff member read. Pure (no I/O, no server-only) so the import form can
 * show the detected platform while typing. The link is only parsed and cleaned: the app NEVER fetches it.
 */

export type ImportPlatform = "facebook" | "instagram" | "threads" | "other";

export const PLATFORM_LABEL: Record<ImportPlatform, string> = { facebook: "Facebook", instagram: "Instagram", threads: "Threads", other: "web" };

/** "Imported from Facebook post" / "Imported from web post". */
export const importedFromLabel = (platform: ImportPlatform) => `Imported from ${PLATFORM_LABEL[platform]} post`;

export const MAX_POST_URL = 500;

const PLATFORM_HOSTS: Record<Exclude<ImportPlatform, "other">, readonly string[]> = {
  facebook: ["facebook.com", "fb.com"],
  instagram: ["instagram.com"],
  threads: ["threads.net", "threads.com"],
};

/** Tracking and session noise that never identifies the post. */
const TRACKING = /^(utm_.*|fbclid|gclid|igsh|igshid|mibextid|ref|ref_.*|__cft__.*|__tn__|sfnsn|s|xmt|rdid|share_url|_rdr|fs|hc_ref|comment_id|reply_comment_id|locale|wtsid|feature)$/i;
/** On Facebook the post is identified by these parameters (permalink.php, photo.php, watch, ...); everything else is dropped. */
const FACEBOOK_KEEP = new Set(["story_fbid", "id", "fbid", "v", "multi_permalinks", "set"]);

export function platformOfHost(hostname: string): ImportPlatform {
  const host = hostname.toLowerCase();
  for (const [platform, hosts] of Object.entries(PLATFORM_HOSTS)) {
    if (hosts.some((h) => host === h || host.endsWith(`.${h}`))) return platform as ImportPlatform;
  }
  return "other";
}

function parse(raw: string): URL | null {
  const text = raw.trim();
  if (!text || text.length > MAX_POST_URL || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

/** The platform a pasted link belongs to; null when it is not a usable http(s) link. */
export function detectPlatform(raw: string): ImportPlatform | null {
  const url = parse(raw);
  return url ? platformOfHost(url.hostname) : null;
}

/**
 * Canonical form used to spot the same post twice: https, lowercase host without www/m/web/mbasic,
 * no fragment, no tracking parameters, no trailing slash. Null when `raw` is not an http(s) link.
 */
export function normalizePostUrl(raw: string): { url: string; platform: ImportPlatform } | null {
  const parsed = parse(raw);
  if (!parsed) return null;
  const platform = platformOfHost(parsed.hostname);
  const host = parsed.hostname.toLowerCase().replace(/^(www|m|web|mbasic|mobile|touch)\./, "");
  const kept = [...parsed.searchParams.entries()]
    .filter(([k]) => (platform === "facebook" ? FACEBOOK_KEEP.has(k.toLowerCase()) : !TRACKING.test(k)))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = kept.length ? `?${new URLSearchParams(kept)}` : "";
  const path = parsed.pathname.replace(/\/+$/, "");
  return { url: `https://${host}${parsed.port && !["80", "443"].includes(parsed.port) ? `:${parsed.port}` : ""}${path}${query}`, platform };
}
