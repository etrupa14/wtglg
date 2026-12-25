import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { inPhilippines } from "../submissions/location";
import { normalizeFacebookUrl, normalizeWebsiteDomain } from "../identity";

/**
 * Prefill an import from a Facebook PAGE through Meta's official Graph API.
 *
 * Boundaries (owner decision, privacy and platform terms):
 * - Pages only. Personal profiles, groups and posts are never fetched (Data Privacy Act RA 10173).
 * - The only request this module can make is `https://graph.facebook.com/<version>/<id-or-username>?fields=...`.
 *   The host is fixed and the path segment is validated, so no user-controlled URL is ever fetched (no SSRF).
 * - Only the page's public business details are requested. No photos, posts, reviews, followers or people.
 * - The app token (FACEBOOK_APP_ID|FACEBOOK_APP_SECRET) stays on the server: it is sent in a header with
 *   `appsecret_proof`, and is never logged or returned.
 */

const GRAPH_HOST = "https://graph.facebook.com";
const DEFAULT_VERSION = "v23.0";
const TIMEOUT_MS = 5000;
/** The only fields ever requested. */
export const GRAPH_FIELDS = "name,about,category,category_list,location,single_line_address,phone,website,hours,link";

// ---------------------------------------------------------------- the link

export type PageLinkRejection = "not_facebook" | "invalid" | "group" | "post" | "profile";
export type PageRef = { ref: string; /** "https://facebook.com/<page>" as stored for duplicate detection. */ pageUrl: string };
export type PageLink = ({ ok: true } & PageRef) | { ok: false; reason: PageLinkRejection };

const HOSTS = new Set(["facebook.com", "fb.com"]);
/** Second path segments that mean "this is a post, photo or video of a page", not the page. */
const POST_SEGMENTS = new Set(["posts", "photos", "photo", "videos", "video", "reel", "reels", "watch", "stories", "permalink", "permalink.php", "story.php", "share", "events", "groups"]);
/** First path segments that are Facebook features or other people-ish areas, not a page. */
const FEATURE_SEGMENTS = new Set(["watch", "reel", "reels", "stories", "story.php", "permalink.php", "photo", "photo.php", "photos", "share", "sharer", "sharer.php", "events", "hashtag", "login", "dialog", "plugins", "marketplace", "gaming", "help", "policies", "friends", "l.php", "l"]);
const USERNAME = /^[A-Za-z0-9.-]{3,80}$/;

/** What a pasted Facebook link points to, for the fetch. Pure: nothing is requested. */
export function parsePageLink(raw: string): PageLink {
  const text = raw.trim();
  if (!text || text.length > 500 || /\s/.test(text)) return { ok: false, reason: "invalid" };
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return { ok: false, reason: "invalid" };
  const host = url.hostname.toLowerCase().replace(/^(www|m|web|mbasic|mobile|touch)\./, "");
  if (!HOSTS.has(host)) return { ok: false, reason: "not_facebook" };

  const segments = url.pathname.split("/").filter(Boolean);
  const [first, second] = segments.map((s) => s.toLowerCase());
  if (!first) return { ok: false, reason: "invalid" };
  if (first === "groups") return { ok: false, reason: "group" };
  if (first === "people") return { ok: false, reason: "profile" };
  if (FEATURE_SEGMENTS.has(first)) return { ok: false, reason: "post" };

  let ref: string | null = null;
  if (first === "profile.php") {
    const id = url.searchParams.get("id");
    ref = id && /^\d{5,20}$/.test(id) ? id : null;
  } else if (first === "pages") {
    ref = [...segments].reverse().find((s) => /^\d{5,20}$/.test(s)) ?? null;
  } else if (second && POST_SEGMENTS.has(second)) {
    return { ok: false, reason: "post" };
  } else if (USERNAME.test(segments[0])) {
    ref = segments[0];
  }
  const normalized = normalizeFacebookUrl(url.toString());
  if (!ref || !normalized) return { ok: false, reason: "invalid" };
  return { ok: true, ref, pageUrl: `https://${normalized}` };
}

// ---------------------------------------------------------------- the response

export type FacebookPageDetails = {
  name: string;
  description: string;
  address: string;
  /** "lat, lng" for the pin field; empty when Facebook has none inside the Philippines. */
  pin: string;
  phone: string;
  website: string;
  hours: string;
  /** Page URL to store as the business's Facebook identifier. */
  facebook: string;
  /** Facebook's own category label, shown as a hint (our categories are picked by staff). */
  categoryHint: string;
};

const graphPage = z.object({
  name: z.string().optional(),
  about: z.string().optional(),
  category: z.string().optional(),
  category_list: z.array(z.object({ name: z.string().optional() })).optional(),
  location: z.object({ street: z.string().optional(), city: z.string().optional(), state: z.string().optional(), latitude: z.number().optional(), longitude: z.number().optional() }).optional(),
  single_line_address: z.string().optional(),
  phone: z.string().optional(),
  website: z.string().optional(),
  hours: z.record(z.string(), z.string()).optional(),
  link: z.string().optional(),
});

const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]] as const;

/** Graph `hours` ({mon_1_open: "08:00", mon_1_close: "17:00", ...}) as "Mon-Fri 08:00-17:00, Sat 09:00-12:00". Empty when it doesn't fit the field. */
export function formatHours(hours: Record<string, string> | undefined): string {
  if (!hours) return "";
  const perDay = DAYS.map(([key]) => {
    const ranges: string[] = [];
    for (let n = 1; n <= 3; n++) {
      const open = hours[`${key}_${n}_open`];
      const close = hours[`${key}_${n}_close`];
      if (open && close) ranges.push(`${open}-${close}`);
    }
    return ranges.join(" & ");
  });
  const groups: { from: number; to: number; text: string }[] = [];
  perDay.forEach((text, i) => {
    if (!text) return;
    const last = groups[groups.length - 1];
    if (last && last.text === text && last.to === i - 1) last.to = i;
    else groups.push({ from: i, to: i, text });
  });
  const out = groups.map((g) => `${g.from === g.to ? DAYS[g.from][1] : `${DAYS[g.from][1]}-${DAYS[g.to][1]}`} ${g.text}`).join(", ");
  return out.length <= 200 ? out : "";
}

const clean = (v: string | undefined, max: number) => (v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Maps a Graph response to form fields. Anything missing or unusable becomes an empty string. */
export function mapPage(json: unknown, link: PageRef): FacebookPageDetails | null {
  const parsed = graphPage.safeParse(json);
  if (!parsed.success || !parsed.data.name) return null;
  const p = parsed.data;
  const loc = p.location;
  const hasPin = typeof loc?.latitude === "number" && typeof loc.longitude === "number" && inPhilippines({ lat: loc.latitude, lng: loc.longitude });
  const website = (p.website ?? "").split(/[\s,]+/).find((w) => normalizeWebsiteDomain(w)) ?? "";
  const ownLink = p.link ? normalizeFacebookUrl(p.link) : null;
  return {
    name: clean(p.name, 120),
    description: clean(p.about, 500),
    address: clean(p.single_line_address || [loc?.street, loc?.city, loc?.state].filter(Boolean).join(", "), 300),
    pin: hasPin ? `${loc!.latitude}, ${loc!.longitude}` : "",
    phone: clean(p.phone, 40),
    website: clean(website, 300),
    hours: formatHours(p.hours),
    facebook: ownLink ? `https://${ownLink}` : link.pageUrl,
    categoryHint: clean(p.category_list?.[0]?.name || p.category, 80),
  };
}

// ---------------------------------------------------------------- the call

export type FetchFailure = "not_configured" | "not_found" | "permission" | "rate_limited" | "unavailable";
export type FetchResult = { ok: true; page: FacebookPageDetails } | { ok: false; code: FetchFailure };

export const FETCH_MESSAGES: Record<FetchFailure, string> = {
  not_configured: "Facebook fetch isn't set up yet. Fill the fields in by hand.",
  not_found: "Facebook didn't return this page. Check the link, or fill the fields in by hand.",
  permission: "Facebook won't share page details with this app until Meta approves it (Page Public Metadata Access). Fill the fields in by hand for now.",
  rate_limited: "Facebook is limiting requests right now. Try again in a few minutes, or fill the fields in by hand.",
  unavailable: "Facebook didn't answer. Try again, or fill the fields in by hand.",
};

export const LINK_MESSAGES: Record<PageLinkRejection, string> = {
  not_facebook: "That isn't a Facebook link.",
  invalid: "That doesn't look like a Facebook page link. Use the page's own address, like facebook.com/pagename.",
  group: "That's a group. Details are only fetched for business Pages; fill the fields in by hand.",
  post: "That's a post or photo. Details are only fetched from the business's Page link; fill the fields in by hand.",
  profile: "That looks like a personal profile. Personal profiles are never fetched.",
};

function config(env: NodeJS.ProcessEnv = process.env) {
  const appId = env.FACEBOOK_APP_ID?.trim();
  const secret = env.FACEBOOK_APP_SECRET?.trim();
  if (!appId || !secret || !/^\d+$/.test(appId)) return null;
  const configured = env.FACEBOOK_GRAPH_VERSION?.trim();
  const version = configured && /^v\d{1,2}\.\d{1,2}$/.test(configured) ? configured : DEFAULT_VERSION;
  return { appId, secret, version };
}

export const isFacebookConfigured = () => config() !== null;

export function failureFor(status: number, body: unknown): FetchFailure {
  const error = (body as { error?: { code?: number; error_subcode?: number; message?: string } } | null)?.error;
  const code = error?.code;
  if (status === 429 || (code !== undefined && [4, 17, 32, 613].includes(code))) return "rate_limited";
  // Code 100 also means "this app lacks Page Public Metadata Access" (the case until Meta approves the app).
  if (code === 100 && /permission|reviewable feature|Page Public/i.test(error?.message ?? "")) return "permission";
  if (code === 100 || code === 803 || status === 404) return "not_found";
  if (code === 10 || code === 190 || code === 3 || (code !== undefined && code >= 200 && code <= 299) || status === 401 || status === 403) return "permission";
  return "unavailable";
}

/** One Graph call for a Page. Never throws: every failure is a code staff can read. */
export async function fetchPage(link: PageRef): Promise<FetchResult> {
  const cfg = config();
  if (!cfg) return { ok: false, code: "not_configured" };
  const token = `${cfg.appId}|${cfg.secret}`;
  const proof = createHmac("sha256", cfg.secret).update(token).digest("hex");
  const url = `${GRAPH_HOST}/${cfg.version}/${encodeURIComponent(link.ref)}?${new URLSearchParams({ fields: GRAPH_FIELDS, appsecret_proof: proof })}`;
  try {
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
      cache: "no-store",
    });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, code: failureFor(res.status, body) };
    const page = mapPage(body, link);
    return page ? { ok: true, page } : { ok: false, code: "not_found" };
  } catch {
    return { ok: false, code: "unavailable" }; // timeout or network; the error can carry the URL, so it is not logged
  }
}
