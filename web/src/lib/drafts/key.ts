import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const MIN_LENGTH = 32;
const digest = (s: string) => createHash("sha256").update(s).digest();

/** Does the request carry the drafts key (`DRAFTS_KEY`)? Always no when the key isn't set, or is too short to be safe. */
export function hasDraftsKey(authorization: string | null): boolean {
  const key = process.env.DRAFTS_KEY?.trim();
  if (!key || key.length < MIN_LENGTH) return false;
  const sent = /^Bearer (\S+)$/.exec(authorization ?? "")?.[1];
  return sent !== undefined && timingSafeEqual(digest(sent), digest(key));
}
