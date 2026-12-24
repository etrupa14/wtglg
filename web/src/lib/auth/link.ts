import "server-only";
import { auth } from "./server";
import { normalizeEmail } from "./access";
import { awaitingDelivery } from "./delivery";

// Process-local throttle so the sign-in form can't be used to flood one inbox. Silent: callers
// get the same result whether or not a request was throttled.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 3;
const recent = new Map<string, number[]>();

function throttled(email: string, now = Date.now()) {
  const hits = (recent.get(email) ?? []).filter((t) => now - t < WINDOW_MS);
  if (hits.length >= MAX_PER_WINDOW) {
    recent.set(email, hits);
    return true;
  }
  hits.push(now);
  recent.set(email, hits);
  if (recent.size > 5000) for (const [k, v] of recent) if (v.every((t) => now - t >= WINDOW_MS)) recent.delete(k);
  return false;
}

/**
 * Ask better-auth to issue a sign-in link. Whether an email is actually sent is decided by the
 * access rule in auth/server.ts, so callers can respond identically for every address.
 * With `awaitSend` (staff invites only) a failed send rejects instead of being logged and ignored.
 */
export async function requestSignInLink(email: string, headers: Headers, options: { awaitSend?: boolean } = {}) {
  const normalized = normalizeEmail(email);
  if (throttled(normalized)) return;
  const issue = () =>
    auth.api.signInMagicLink({
      body: { email: normalized, callbackURL: "/admin", errorCallbackURL: "/admin/sign-in" },
      headers,
    });
  await (options.awaitSend ? awaitingDelivery(issue) : issue());
}
