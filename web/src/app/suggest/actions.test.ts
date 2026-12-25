import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  ip: "203.0.113.7",
  hasGuest: false,
  expand: vi.fn(async (raw: string) => raw),
  ensureGuest: vi.fn(async () => "11111111-1111-4111-8111-111111111111"),
  submitNewPlace: vi.fn(async () => {}),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": m.ip }),
  cookies: async () => ({ get: () => (m.hasGuest ? { value: "11111111-1111-4111-8111-111111111111" } : undefined), set: vi.fn() }),
}));
vi.mock("@/lib/maps-links", () => ({ expandMapsLink: m.expand }));
vi.mock("@/lib/guests/session", async () => {
  // Real ensureGuestWithinLimit, with the guest lookups faked.
  const { createRateLimiter } = await import("@/lib/rate-limit");
  const limiter = createRateLimiter({ windowMs: 10 * 60_000, max: 20 });
  return {
    ensureGuestWithinLimit: async (ip: string) => (!m.hasGuest && !limiter.allow(ip) ? null : m.ensureGuest()),
  };
});
vi.mock("@/lib/submissions", async (orig) => ({ ...(await orig<typeof import("@/lib/submissions")>()), submitNewPlace: m.submitNewPlace }));

import { suggestPlace } from "./actions";

const form = (extra: Record<string, string> = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: "Cafe", location: "https://maps.app.goo.gl/abc", ...extra })) f.set(k, v);
  return f;
};

beforeEach(() => {
  m.expand.mockClear();
  m.ensureGuest.mockClear();
  m.submitNewPlace.mockClear();
  m.hasGuest = false;
});

describe("suggest actions: limits run before any work", () => {
  it("caps requests per client address before creating a guest or expanding a Maps link", async () => {
    m.ip = "198.51.100.1";
    m.hasGuest = true; // a returning visitor: only the per-address cap applies
    const results = [];
    for (let i = 0; i < 31; i++) results.push(await suggestPlace({}, form()));
    expect(results.slice(0, 30).every((r) => r.ok)).toBe(true);
    expect(results[30]).toMatchObject({ error: expect.stringMatching(/try again/i) });
    // The refused request did no work: 30 expansions, 30 guest lookups, no more.
    expect(m.expand).toHaveBeenCalledTimes(30);
    expect(m.ensureGuest).toHaveBeenCalledTimes(30);
  });

  it("an IPv6 client rotating its interface id is still one client", async () => {
    let refused = 0;
    for (let i = 0; i < 40; i++) {
      m.ip = `2001:db8:1:2:${i.toString(16)}:abcd::1`;
      const r = await suggestPlace({}, form());
      if (!r.ok) refused++;
    }
    expect(refused).toBeGreaterThan(0);
    expect(m.ensureGuest.mock.calls.length).toBeLessThanOrEqual(20); // the new-guest cap hit first
  });

  it("refuses without expanding the link when the address can't mint another guest", async () => {
    m.ip = "198.51.100.99";
    for (let i = 0; i < 20; i++) await suggestPlace({}, form());
    m.expand.mockClear();
    const refused = await suggestPlace({}, form());
    expect(refused.ok).toBeUndefined();
    expect(m.expand).not.toHaveBeenCalled();
  });

  it("honeypot submissions do nothing at all", async () => {
    m.ip = "198.51.100.50";
    expect(await suggestPlace({}, form({ company: "Acme" }))).toMatchObject({ ok: true });
    expect(m.expand).not.toHaveBeenCalled();
    expect(m.ensureGuest).not.toHaveBeenCalled();
  });
});
