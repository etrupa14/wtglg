import "server-only";

export class MissingAppUrlError extends Error {
  constructor() {
    super("APP_URL is not set. Invite links must point at the public site, so set APP_URL (e.g. https://wtggrlg.com) and restart.");
    this.name = "MissingAppUrlError";
  }
}

/**
 * The public origin for invite links. APP_URL when set. Without it, only outside production we fall back to the
 * request's Host (local dev): in production the Host header is client-controlled, and a poisoned one would put an
 * attacker's domain in a link that carries a private token, so we refuse instead.
 */
export function inviteOrigin(env: { APP_URL?: string; NODE_ENV?: string }, headers: Headers): string {
  const configured = env.APP_URL?.trim();
  if (configured && /^https?:\/\//.test(configured)) return configured.replace(/\/$/, "");
  if (env.NODE_ENV === "production") throw new MissingAppUrlError();
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  const proto = headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
