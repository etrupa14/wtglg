import "server-only";
import { auth } from "./server";
import { normalizeEmail } from "./access";
import { awaitingDelivery } from "./delivery";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";

// Process-local throttles so the sign-in form can't be used to flood one inbox or to probe from one
// address. Silent: callers get the same result whether or not a request was throttled.
const emailLimiter = createRateLimiter({ windowMs: 60 * 60_000, max: 5 });
const ipLimiter = createRateLimiter({ windowMs: 10 * 60_000, max: 10 });

/** Per-client-IP limit for the public sign-in form. False = over the limit (respond as usual, send nothing). */
export function signInIpAllowed(headers: Headers): boolean {
  return ipLimiter.allow(clientIp(headers));
}

/**
 * Ask better-auth to issue a sign-in link. Whether an email is actually sent is decided by the
 * access rule in auth/server.ts, so callers can respond identically for every address.
 * With `awaitSend` (staff invites only) a failed send rejects instead of being logged and ignored.
 */
export async function requestSignInLink(email: string, headers: Headers, options: { awaitSend?: boolean } = {}) {
  const normalized = normalizeEmail(email);
  if (!emailLimiter.allow(normalized)) return;
  const issue = () =>
    auth.api.signInMagicLink({
      body: { email: normalized, callbackURL: "/admin", errorCallbackURL: "/admin/sign-in" },
      headers,
    });
  await (options.awaitSend ? awaitingDelivery(issue) : issue());
}
