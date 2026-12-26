import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The SEO job runs in a pg-boss worker, outside any request, where Next's revalidateTag/revalidatePath can't run
 * (they need a request's work store). So the job asks the server to do it: a POST to /api/internal/revalidate on the
 * same machine, signed with a token derived from BETTER_AUTH_SECRET (never sent anywhere else).
 */
export const REVALIDATE_ROUTE = "/api/internal/revalidate";
export type RevalidateRequest = { tags: string[]; paths: string[] };

export function internalToken(): string | null {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) return null;
  return createHmac("sha256", secret).update("wtglg:internal-revalidate:v1").digest("base64url");
}

export function isInternalToken(value: string | null): boolean {
  const expected = internalToken();
  if (!expected || !value) return false;
  const a = Buffer.from(value);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The local server (the worker runs inside it). PORT is what `next start`/`next dev` listen on. */
const localOrigin = () => `http://127.0.0.1:${process.env.PORT || 3000}`;

export async function revalidateViaServer(req: RevalidateRequest, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!req.tags.length && !req.paths.length) return;
  const token = internalToken();
  if (!token) throw new Error("BETTER_AUTH_SECRET is not set: cannot sign the revalidation request");
  const res = await fetchImpl(`${localOrigin()}${REVALIDATE_ROUTE}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-token": token },
    body: JSON.stringify(req),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`revalidation answered ${res.status}`);
}
