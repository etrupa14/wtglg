import { isIP } from "node:net";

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

/** Eight 16-bit groups of an IPv6 address, or null when it isn't one. Handles "::" and a trailing dotted IPv4. */
function ipv6Groups(address: string): number[] | null {
  let addr = address.split("%")[0].toLowerCase();
  if (isIP(addr) !== 6) return null;
  const tail = addr.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (tail) {
    const [a, b, c, d] = tail.slice(1).map(Number);
    addr = addr.slice(0, tail.index) + ((a << 8) | b).toString(16) + ":" + ((c << 8) | d).toString(16);
  }
  const [head, rest] = addr.split("::");
  const front = head ? head.split(":") : [];
  const back = rest === undefined ? [] : rest ? rest.split(":") : [];
  const fill = rest === undefined ? [] : Array<string>(8 - front.length - back.length).fill("0");
  const groups = [...front, ...fill, ...back].map((g) => parseInt(g, 16));
  return groups.length === 8 && groups.every((g) => Number.isInteger(g)) ? groups : null;
}

/**
 * The key a client is limited by. IPv4 as is. IPv6 by its /64 prefix: one subscriber normally gets a whole /64,
 * so keying by the full address would let a single host rotate through billions of "different" clients.
 * IPv4-mapped IPv6 (::ffff:1.2.3.4) counts as the IPv4 address.
 */
export function limitKey(address: string): string {
  const groups = ipv6Groups(address);
  if (!groups) return address;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  }
  return `${groups.slice(0, 4).map((g) => g.toString(16)).join(":")}::/64`;
}

/**
 * The client IP as seen by the reverse proxy: the first `x-forwarded-for` value (Caddy sets it and
 * overwrites anything the client sent), or "unknown" when absent. Use it as a rate-limit key: IPv6
 * addresses are reduced to their /64 prefix (see `limitKey`).
 */
export function clientIp(headers: Headers): string {
  const first = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first ? limitKey(first) : "unknown";
}
