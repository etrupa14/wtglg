/**
 * Strong identity signals pulled from URLs, handles and phone numbers. An exact
 * (kind, valueNormalized) hit means "same place", so normalisation must be canonical:
 * two spellings of the same account must produce the same value.
 */
import { parsePhoneNumberFromString } from "libphonenumber-js";

export type IdentifierKind =
  | "google_place_id"
  | "facebook_url"
  | "instagram_handle"
  | "threads_handle"
  | "website_domain"
  | "phone";

export type Identifier = { kind: IdentifierKind; valueNormalized: string };

const DEFAULT_PHONE_REGION = "PH";

/** Parses "https://x.com/a", "x.com/a" or "www.x.com/a"; returns null if it is not URL-shaped. */
function parseUrl(raw: string): URL | null {
  const text = raw.trim();
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url : null;
  } catch {
    return null;
  }
}

const hostOf = (url: URL) => url.hostname.toLowerCase().replace(/^(www|m|web|mbasic|mobile|touch)\./, "");

const FACEBOOK_HOSTS = new Set(["facebook.com", "fb.com"]);
/** First path segments on facebook.com that are features, not a page. */
const FACEBOOK_RESERVED = new Set([
  "share", "sharer", "sharer.php", "story.php", "permalink.php", "photo", "photo.php", "photos", "watch", "groups",
  "events", "hashtag", "login", "dialog", "plugins", "reel", "reels", "stories", "marketplace", "gaming", "help", "policies",
]);

/** Canonical Facebook page: "facebook.com/<name>" (lowercase), "facebook.com/profile.php?id=N" or "facebook.com/pages/N". */
export function normalizeFacebookUrl(raw: string): string | null {
  const url = parseUrl(raw);
  if (!url || !FACEBOOK_HOSTS.has(hostOf(url))) return null;
  const segments = url.pathname.split("/").filter(Boolean).map((s) => s.toLowerCase());
  const [first] = segments;
  if (!first) return null;
  if (first === "profile.php") {
    const id = url.searchParams.get("id");
    return id && /^\d+$/.test(id) ? `facebook.com/profile.php?id=${id}` : null;
  }
  if (first === "pages") {
    const id = [...segments].reverse().find((s) => /^\d{5,}$/.test(s));
    return id ? `facebook.com/pages/${id}` : null;
  }
  if (FACEBOOK_RESERVED.has(first)) return null;
  return `facebook.com/${first}`; // tracking params (fbclid, mibextid, ...) and sub-paths (/posts/1) are dropped
}

const HANDLE = /^[a-z0-9._]{1,30}$/;
const INSTAGRAM_RESERVED = new Set(["p", "reel", "reels", "tv", "stories", "explore", "accounts", "share", "direct", "about"]);

function bareHandle(raw: string): string | null {
  const handle = raw.trim().replace(/^@/, "").toLowerCase();
  return HANDLE.test(handle) && !/^\.|\.$/.test(handle) ? handle : null;
}

/** Instagram handle from "@name", "name" or an instagram.com/name URL. Post, reel and story URLs yield null. */
export function normalizeInstagramHandle(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (/[/.]/.test(text) && /instagram\.com|instagr\.am/i.test(text)) {
    const url = parseUrl(text);
    if (!url || !/^(instagram\.com|instagr\.am)$/.test(hostOf(url))) return null;
    const [first] = url.pathname.split("/").filter(Boolean);
    if (!first || INSTAGRAM_RESERVED.has(first.toLowerCase())) return null;
    return bareHandle(first);
  }
  return /[/:]/.test(text) ? null : bareHandle(text);
}

/** Threads handle from "@name" or threads.net/@name / threads.com/@name URLs. Post URLs (/@name/post/x) still identify the author. */
export function normalizeThreadsHandle(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (/threads\.(net|com)/i.test(text)) {
    const url = parseUrl(text);
    if (!url || !/^threads\.(net|com)$/.test(hostOf(url))) return null;
    const [first] = url.pathname.split("/").filter(Boolean);
    return first?.startsWith("@") ? bareHandle(first) : null; // /t/<code> short links carry no handle
  }
  return /[/:]/.test(text) ? null : bareHandle(text);
}

/** Hosts that are platforms, not a business's own site. They never count as a website identity. */
const NON_WEBSITE_DOMAINS = [
  "facebook.com", "fb.com", "fb.me", "instagram.com", "instagr.am", "threads.net", "threads.com", "tiktok.com", "twitter.com",
  "x.com", "youtube.com", "youtu.be", "linktr.ee", "linkin.bio", "beacons.ai", "wa.me", "whatsapp.com", "m.me", "messenger.com",
  "google.com", "goo.gl", "g.page", "maps.app.goo.gl", "tripadvisor.com", "yelp.com", "foursquare.com", "booking.com",
  "agoda.com", "airbnb.com", "wikipedia.org", "wikimedia.org", "pinterest.com", "linkedin.com", "t.me",
];

const isNonWebsite = (host: string) => NON_WEBSITE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));

/** Registrable-looking host without "www.", e.g. "https://www.BahayKape.ph/menu" -> "bahaykape.ph". Social domains yield null. */
export function normalizeWebsiteDomain(raw: string): string | null {
  const url = parseUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || isNonWebsite(host)) return null;
  return host;
}

/** E.164 ("+639171234567"); numbers without a country code are read as Philippine. Invalid numbers yield null. */
export function normalizePhone(raw: string, region: "PH" | undefined = DEFAULT_PHONE_REGION): string | null {
  const parsed = parsePhoneNumberFromString(raw.trim(), region);
  return parsed?.isValid() ? parsed.number : null;
}

export function normalizeGooglePlaceId(raw: string): string | null {
  const id = raw.trim();
  return /^[A-Za-z0-9_-]{10,}$/.test(id) ? id : null;
}

export type IdentifierFields = {
  googlePlaceId?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  threads?: string | null;
  website?: string | null;
  phone?: string | null;
};

function dedupe(list: Identifier[]): Identifier[] {
  const seen = new Set<string>();
  return list.filter((i) => {
    const key = `${i.kind}:${i.valueNormalized}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

/** Identifiers from explicit form fields. Unparseable values are skipped. */
export function identifiersFromFields(fields: IdentifierFields): Identifier[] {
  const out: Identifier[] = [];
  const add = (kind: IdentifierKind, value: string | null | undefined, normalize: (v: string) => string | null) => {
    const valueNormalized = value ? normalize(value) : null;
    if (valueNormalized) out.push({ kind, valueNormalized });
  };
  add("google_place_id", fields.googlePlaceId, normalizeGooglePlaceId);
  add("facebook_url", fields.facebook, normalizeFacebookUrl);
  add("instagram_handle", fields.instagram, normalizeInstagramHandle);
  add("threads_handle", fields.threads, normalizeThreadsHandle);
  add("website_domain", fields.website, normalizeWebsiteDomain);
  add("phone", fields.phone, (v) => normalizePhone(v));
  return dedupe(out);
}

const URL_TOKEN = /(?:https?:\/\/|www\.)[^\s<>"')\]]+|\b(?:[a-z0-9-]+\.)?(?:facebook|instagram|threads)\.(?:com|net)\/[^\s<>"')\]]+/gi;
const PHONE_TOKEN = /\+?\d[\d\s().-]{6,}\d/g;
const HANDLE_TOKEN = /(?<![\w@.])@[a-z0-9._]{2,30}/gi;

/**
 * Pulls identifiers out of free text (a post caption, a pasted link, a bio). Bare "@handle" is read as
 * Instagram (the usual case in PH captions); Threads needs its URL. Facebook post URLs resolve to the page.
 */
export function extractIdentifiers(text: string): Identifier[] {
  const out: Identifier[] = [];
  const urls = (text.match(URL_TOKEN) ?? []).map((u) => u.replace(/[.,;:!?]+$/, ""));
  for (const u of urls) {
    const facebook = normalizeFacebookUrl(u);
    const instagram = /instagram\.com|instagr\.am/i.test(u) ? normalizeInstagramHandle(u) : null;
    const threads = /threads\.(net|com)/i.test(u) ? normalizeThreadsHandle(u) : null;
    const website = normalizeWebsiteDomain(u);
    if (facebook) out.push({ kind: "facebook_url", valueNormalized: facebook });
    if (instagram) out.push({ kind: "instagram_handle", valueNormalized: instagram });
    if (threads) out.push({ kind: "threads_handle", valueNormalized: threads });
    if (website) out.push({ kind: "website_domain", valueNormalized: website });
  }
  const rest = urls.reduce((t, u) => t.replace(u, " "), text); // keep ids inside URLs from looking like phone numbers
  for (const m of rest.match(HANDLE_TOKEN) ?? []) {
    const handle = normalizeInstagramHandle(m);
    if (handle) out.push({ kind: "instagram_handle", valueNormalized: handle });
  }
  for (const m of rest.match(PHONE_TOKEN) ?? []) {
    const phone = normalizePhone(m);
    if (phone) out.push({ kind: "phone", valueNormalized: phone });
  }
  return dedupe(out);
}

export { dedupe as dedupeIdentifiers };
