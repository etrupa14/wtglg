import { describe, expect, it } from "vitest";
import { normalizeAddress, normalizeName } from "./normalize";
import { distanceScore, LIKELY_DUPLICATE, MIN_REPORTED_SCORE, scoreMatch, trigramSimilarity, type PlaceFingerprint } from "./match";

const fp = (name: string, lat: number, lng: number, address = "", identifiers: PlaceFingerprint["identifiers"] = []): PlaceFingerprint => ({
  nameNormalized: normalizeName(name),
  addressNormalized: normalizeAddress(address),
  location: { lat, lng },
  identifiers,
});

// 0.001 degrees of latitude is about 111 m.
const BASE = { lat: 9.7869, lng: 126.1563 };

describe("trigramSimilarity", () => {
  it("is 1 for equal text, 0 for disjoint text, symmetric in between", () => {
    expect(trigramSimilarity("bahay", "bahay")).toBe(1);
    expect(trigramSimilarity("abc", "xyz")).toBe(0);
    expect(trigramSimilarity("", "abc")).toBe(0);
    expect(trigramSimilarity("magpupungko", "magpupungko rock")).toBeCloseTo(trigramSimilarity("magpupungko rock", "magpupungko"));
    expect(trigramSimilarity("tide", "tidal")).toBeGreaterThan(0);
  });
});

describe("distanceScore", () => {
  it("is strong inside 150 m, weak up to 500 m and zero beyond", () => {
    expect(distanceScore(0)).toBe(1);
    expect(distanceScore(150)).toBe(1);
    expect(distanceScore(325)).toBeCloseTo(0.65);
    expect(distanceScore(500)).toBeCloseTo(0.3);
    expect(distanceScore(501)).toBe(0);
  });
});

describe("scoreMatch", () => {
  it("is decisive on an exact identifier hit, whatever else differs", () => {
    const id = { kind: "facebook_url" as const, valueNormalized: "facebook.com/bahaykape" };
    const r = scoreMatch(fp("Totally Different", 14.5, 121, "", [id]), fp("Bahay Kape", BASE.lat, BASE.lng, "", [id]));
    expect(r.score).toBe(1);
    expect(r.reasons[0]).toMatch(/Same facebook url/);
  });

  it("does not treat a different value of the same kind as a hit", () => {
    const r = scoreMatch(
      fp("Alpha", BASE.lat, BASE.lng, "", [{ kind: "phone", valueNormalized: "+639171111111" }]),
      fp("Omega", BASE.lat + 0.0003, BASE.lng, "", [{ kind: "phone", valueNormalized: "+639172222222" }]),
    );
    expect(r.score).toBeLessThan(1);
  });

  it("flags the same name a few metres away as a likely duplicate", () => {
    const r = scoreMatch(fp("Bahay Café", BASE.lat + 0.0003, BASE.lng), fp("Bahay Kape", BASE.lat, BASE.lng));
    expect(r.score).toBeGreaterThanOrEqual(LIKELY_DUPLICATE);
    expect(r.reasons.join()).toMatch(/m away/);
    expect(r.reasons.join()).toMatch(/Name similarity 100%/);
  });

  it("uses addresses when both exist", () => {
    const withAddr = scoreMatch(
      fp("Tide Bar", BASE.lat + 0.002, BASE.lng, "Tourism Road, General Luna"),
      fp("Tide Bar", BASE.lat, BASE.lng, "Tourism Rd., General Luna, Philippines"),
    );
    expect(withAddr.reasons.join()).toMatch(/Address similarity 100%/);
    expect(withAddr.score).toBeGreaterThan(LIKELY_DUPLICATE - 0.1);
  });

  it("keeps different places next door apart", () => {
    const r = scoreMatch(fp("Lola's Kinilaw Stall", BASE.lat + 0.0003, BASE.lng), fp("Tide Bar", BASE.lat, BASE.lng));
    expect(r.score).toBeLessThan(MIN_REPORTED_SCORE + 0.25);
    expect(r.score).toBeLessThan(LIKELY_DUPLICATE);
  });

  it("does not link places far apart that only share a name (chains)", () => {
    const r = scoreMatch(fp("Kalye Kape", 14.5639, 121.0292), fp("Kalye Kape", BASE.lat, BASE.lng));
    expect(r.score).toBeLessThan(LIKELY_DUPLICATE);
  });

  it("scores a same-name place at the edge of the range (~480 m) as a possible, not certain, match", () => {
    const r = scoreMatch(fp("Bahay Kape", BASE.lat + 0.0043, BASE.lng), fp("Bahay Kape", BASE.lat, BASE.lng));
    expect(r.score).toBeGreaterThan(MIN_REPORTED_SCORE);
    expect(r.score).toBeLessThan(LIKELY_DUPLICATE);
  });
});
