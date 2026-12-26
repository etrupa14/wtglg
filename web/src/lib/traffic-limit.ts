import { isIP } from "node:net";
import { limitKey } from "./rate-limit";

/**
 * Per-address cap on ALL requests (pages, prefetches, scripts, images), so one scraper can't slow the server down or
 * run up the transfer bill. Far above what people do: a first page load is a few dozen requests, and many phones on
 * one mobile network can share an address. Kept in this process's memory; resets on restart.
 */
export const TRAFFIC_LIMITS = [
  { windowMs: 60_000, max: 1_200 },
  { windowMs: 24 * 60 * 60_000, max: 40_000 },
] as const;

const MAX_KEYS = 20_000;

type Window = { start: number; count: number };
export type TrafficLimiter = {
  /** Counts a request. Returns 0 when it is allowed, else the seconds until the client may try again. */
  hit(key: string, now?: number): number;
  size(): number;
};

/** Fixed-window counters: two numbers per window, so it stays small and fast on every request. */
export function createTrafficLimiter(limits: readonly { windowMs: number; max: number }[] = TRAFFIC_LIMITS, maxKeys = MAX_KEYS): TrafficLimiter {
  const byKey = new Map<string, Window[]>();
  return {
    hit(key, now = Date.now()) {
      const windows = byKey.get(key) ?? limits.map(() => ({ start: now, count: 0 }));
      // Re-insert so Map order tracks recency; the least recently seen address goes first when full.
      byKey.delete(key);
      byKey.set(key, windows);
      if (byKey.size > maxKeys) byKey.delete(byKey.keys().next().value!);
      let wait = 0;
      limits.forEach(({ windowMs, max }, i) => {
        const w = windows[i];
        if (now - w.start >= windowMs) Object.assign(w, { start: now, count: 0 });
        if (w.count >= max) wait = Math.max(wait, Math.ceil((w.start + windowMs - now) / 1000));
      });
      if (!wait) windows.forEach((w) => w.count++);
      return wait;
    },
    size: () => byKey.size,
  };
}

const isLoopback = (address: string) => address === "::1" || limitKey(address).startsWith("127.");

/**
 * The address to count a request against, or null to let it through: the server's own calls (health check, SEO job)
 * come from loopback. In production Caddy sets X-Forwarded-For itself, so a visitor can't claim to be loopback.
 */
export function trafficKey(headers: Headers): string | null {
  const address = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (!address || !isIP(address) || isLoopback(address)) return null;
  return limitKey(address);
}
