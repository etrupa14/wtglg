import { siteUrl } from "../site";

/**
 * IndexNow (https://www.indexnow.org): tells participating search engines that URLs changed, so they recrawl soon.
 * Off unless INDEXNOW_KEY is set. The key is also served at /indexnow-key.txt (app/indexnow-key.txt/route.ts), which
 * is how the engines check we own the host.
 */
const KEY = /^[A-Za-z0-9-]{8,128}$/;
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const INDEXNOW_KEY_PATH = "/indexnow-key.txt";
const MAX_URLS = 10_000;

export function indexNowKey(): string | null {
  const key = process.env.INDEXNOW_KEY?.trim();
  return key && KEY.test(key) ? key : null;
}

type Fetch = typeof fetch;

/** Pings IndexNow with absolute URLs on our host. Returns false (and sends nothing) without a key or URLs. */
export async function pingIndexNow(urls: string[], fetchImpl: Fetch = fetch): Promise<boolean> {
  const key = indexNowKey();
  const origin = siteUrl();
  const host = new URL(origin).host;
  const list = [...new Set(urls)].filter((u) => u.startsWith(`${origin}/`) || u === origin).slice(0, MAX_URLS);
  if (!key || !list.length) return false;
  const res = await fetchImpl(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host, key, keyLocation: `${origin}${INDEXNOW_KEY_PATH}`, urlList: list }),
    signal: AbortSignal.timeout(10_000),
  });
  // 200 OK and 202 Accepted are success; 4xx means a bad key or request (retrying won't help), 5xx/429 are worth a retry.
  if (res.status === 429 || res.status >= 500) throw new Error(`IndexNow answered ${res.status}`);
  if (!res.ok) console.warn(`[seo] IndexNow refused the ping (${res.status})`);
  return res.ok;
}
