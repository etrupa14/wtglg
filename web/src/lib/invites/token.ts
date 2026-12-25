import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Preview-link tokens. 32 random bytes, base64url (43 characters). Only the SHA-256 hex digest is stored,
 * so a database leak does not leak working links; the raw token exists once, in the link shown to staff.
 */

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export function newToken(): { token: string; hash: string; hint: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token), hint: token.slice(-4) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Cheap shape check before touching the database: anything else can't be one of our tokens. */
export const isTokenShaped = (token: unknown): token is string => typeof token === "string" && TOKEN_SHAPE.test(token);

/** Constant-time comparison of two hex digests (equal length by construction; unequal lengths are simply false). */
export function sameDigest(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
