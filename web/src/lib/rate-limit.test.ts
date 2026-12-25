import { describe, expect, it } from "vitest";
import { clientIp, createRateLimiter, limitKey } from "./rate-limit";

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

describe("IPv6 keys", () => {
  it("keys IPv6 by its /64, so rotating the interface id doesn't dodge a limit", () => {
    const a = clientIp(new Headers({ "x-forwarded-for": "2001:db8:abcd:12:1111:2222:3333:4444" }));
    const b = clientIp(new Headers({ "x-forwarded-for": "2001:db8:abcd:12:ffff::1" }));
    const otherNet = clientIp(new Headers({ "x-forwarded-for": "2001:db8:abcd:13::1" }));
    expect(a).toBe("2001:db8:abcd:12::/64");
    expect(b).toBe(a);
    expect(otherNet).not.toBe(a);
  });

  it("normalises compressed, upper-case and zone-id forms", () => {
    expect(limitKey("2001:DB8::1")).toBe("2001:db8:0:0::/64");
    expect(limitKey("2001:db8:0:0:0:0:0:1")).toBe("2001:db8:0:0::/64");
    expect(limitKey("::1")).toBe("0:0:0:0::/64");
    expect(limitKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it("leaves IPv4 alone and unwraps IPv4-mapped IPv6", () => {
    expect(limitKey("203.0.113.7")).toBe("203.0.113.7");
    expect(limitKey("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(limitKey("::ffff:cb00:7107")).toBe("203.0.113.7");
  });

  it("passes junk through unchanged", () => {
    expect(limitKey("not-an-ip")).toBe("not-an-ip");
  });
});
