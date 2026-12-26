import { describe, expect, it } from "vitest";
import { createTrafficLimiter, trafficKey } from "./traffic-limit";

describe("createTrafficLimiter", () => {
  it("refuses over the limit, says how long to wait, and recovers", () => {
    const l = createTrafficLimiter([{ windowMs: 10_000, max: 2 }]);
    expect(l.hit("a", 0)).toBe(0);
    expect(l.hit("a", 1_000)).toBe(0);
    expect(l.hit("a", 4_000)).toBe(6);
    expect(l.hit("b", 4_000)).toBe(0);
    expect(l.hit("a", 10_000)).toBe(0);
  });
  it("applies the longer window too", () => {
    const l = createTrafficLimiter([{ windowMs: 1_000, max: 2 }, { windowMs: 100_000, max: 3 }]);
    for (const t of [0, 1, 1_000]) expect(l.hit("a", t)).toBe(0);
    expect(l.hit("a", 2_000)).toBe(98);
  });
  it("keeps memory bounded, dropping the least recently seen", () => {
    const l = createTrafficLimiter([{ windowMs: 1_000, max: 1 }], 2);
    for (const k of ["a", "b", "c"]) l.hit(k, 0);
    expect(l.size()).toBe(2);
    expect(l.hit("c", 1)).toBeGreaterThan(0);
  });
});

describe("trafficKey", () => {
  const key = (xff?: string) => trafficKey(new Headers(xff ? { "x-forwarded-for": xff } : {}));
  it("counts visitors by address, IPv6 by /64", () => {
    expect(key("203.0.113.7")).toBe("203.0.113.7");
    expect(key("2001:db8:1:2:3::4")).toBe(key("2001:db8:1:2:ffff::1"));
  });
  it("lets the server's own calls through", () => {
    for (const a of [undefined, "127.0.0.1", "::1", "::ffff:127.0.0.1"]) expect(key(a)).toBeNull();
  });
});
