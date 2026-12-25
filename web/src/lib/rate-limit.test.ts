import { describe, expect, it } from "vitest";
import { clientIp, createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("allows up to max per window, then refuses until the window slides", () => {
    const l = createRateLimiter({ windowMs: 1000, max: 2 });
    expect(l.allow("a", 0)).toBe(true);
    expect(l.allow("a", 100)).toBe(true);
    expect(l.allow("a", 200)).toBe(false);
    expect(l.allow("a", 900)).toBe(false);
    expect(l.allow("a", 1001)).toBe(true); // first hit expired
    expect(l.allow("a", 1050)).toBe(false);
  });

  it("does not count refused attempts against the window", () => {
    const l = createRateLimiter({ windowMs: 1000, max: 1 });
    expect(l.allow("a", 0)).toBe(true);
    for (let t = 100; t < 900; t += 100) expect(l.allow("a", t)).toBe(false);
    expect(l.allow("a", 1000)).toBe(true);
  });

  it("tracks keys independently", () => {
    const l = createRateLimiter({ windowMs: 1000, max: 1 });
    expect(l.allow("a", 0)).toBe(true);
    expect(l.allow("b", 0)).toBe(true);
    expect(l.allow("a", 1)).toBe(false);
  });

  it("evicts expired keys and caps the map size", () => {
    const l = createRateLimiter({ windowMs: 1000, max: 1, maxKeys: 10 });
    for (let i = 0; i < 10; i++) l.allow(`old${i}`, 0);
    l.allow("new", 5000); // over the cap: the expired ones are swept
    expect(l.size()).toBe(1);

    for (let i = 0; i < 100; i++) l.allow(`live${i}`, 6000);
    expect(l.size()).toBeLessThanOrEqual(10);
    expect(l.allow("live99", 6001)).toBe(false); // most recent keys are kept
  });
});

describe("clientIp", () => {
  it("uses the first x-forwarded-for value", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-forwarded-for": " 203.0.113.7 " }))).toBe("203.0.113.7");
  });
  it("falls back to unknown", () => {
    expect(clientIp(new Headers())).toBe("unknown");
    expect(clientIp(new Headers({ "x-forwarded-for": "" }))).toBe("unknown");
  });
});
