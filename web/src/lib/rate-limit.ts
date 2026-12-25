/**
 * Small process-local sliding-window limiter. Good enough for a single-instance deploy; it resets on
 * restart and is not shared between instances. Memory is bounded: expired keys are evicted and the
 * map never holds more than `maxKeys` keys (the least recently used go first).
 */
export type RateLimiter = {
  /** Records an attempt for `key`. Returns true when it is allowed, false when over the limit. */
  allow(key: string, now?: number): boolean;
  /** Number of tracked keys (for tests and monitoring). */
  size(): number;
};

export function createRateLimiter(opts: { windowMs: number; max: number; maxKeys?: number }): RateLimiter {
  const { windowMs, max, maxKeys = 5000 } = opts;
  const hitsByKey = new Map<string, number[]>();

  function evict(now: number) {
    for (const [key, hits] of hitsByKey) {
      if (hits.every((t) => now - t >= windowMs)) hitsByKey.delete(key);
    }
    // Still over the cap (a flood of distinct live keys): drop the least recently used.
    for (const key of hitsByKey.keys()) {
      if (hitsByKey.size <= maxKeys) break;
      hitsByKey.delete(key);
    }
  }

  return {
    allow(key, now = Date.now()) {
      const hits = (hitsByKey.get(key) ?? []).filter((t) => now - t < windowMs);
      // Re-insert so Map order tracks recency.
      hitsByKey.delete(key);
      const allowed = hits.length < max;
      if (allowed) hits.push(now);
      hitsByKey.set(key, hits);
      if (hitsByKey.size > maxKeys) evict(now);
      return allowed;
    },
    size: () => hitsByKey.size,
  };
}

/**
 * The client IP as seen by the reverse proxy: the first `x-forwarded-for` value (Caddy sets it and
 * overwrites anything the client sent), or "unknown" when absent.
 */
export function clientIp(headers: Headers): string {
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first || "unknown";
}
