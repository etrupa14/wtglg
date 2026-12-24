import { describe, expect, it } from "vitest";
import { MAX_WAYPOINTS, directionsUrl, distanceKm, formatDistance, routeUrls } from "./maps";

const stop = (i: number) => ({ lat: 10 + i / 100, lng: 120 + i / 100 });

describe("directionsUrl", () => {
  it("navigates from the visitor's location to the place", () => {
    const url = new URL(directionsUrl({ lat: 9.8126, lng: 126.1611 }));
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("destination")).toBe("9.8126,126.1611");
    expect(url.searchParams.has("origin")).toBe(false);
  });
});

describe("routeUrls", () => {
  it("returns nothing for an empty plan", () => {
    expect(routeUrls([])).toEqual([]);
  });

  it("uses plain directions for a single stop", () => {
    expect(routeUrls([stop(0)])).toEqual([directionsUrl(stop(0))]);
  });

  it("keeps stops in plan order: first is origin, last is destination, the rest are waypoints", () => {
    const [url] = routeUrls([stop(0), stop(1), stop(2), stop(3)]).map((u) => new URL(u));
    expect(url.searchParams.get("origin")).toBe("10,120");
    expect(url.searchParams.get("destination")).toBe("10.03,120.03");
    expect(url.searchParams.get("waypoints")).toBe("10.01,120.01|10.02,120.02");
  });

  it("fits origin + 9 waypoints + destination in one link", () => {
    expect(routeUrls(Array.from({ length: MAX_WAYPOINTS + 2 }, (_, i) => stop(i)))).toHaveLength(1);
  });

  it("splits longer routes, each part starting where the previous ended", () => {
    const urls = routeUrls(Array.from({ length: 15 }, (_, i) => stop(i))).map((u) => new URL(u));
    expect(urls).toHaveLength(2);
    expect(urls[0].searchParams.get("destination")).toBe(urls[1].searchParams.get("origin"));
    expect(urls[1].searchParams.get("destination")).toBe("10.14,120.14");
    const waypoints = urls.map((u) => u.searchParams.get("waypoints")?.split("|").length ?? 0);
    expect(Math.max(...waypoints)).toBeLessThanOrEqual(MAX_WAYPOINTS);
  });
});

describe("distance", () => {
  it("measures straight-line distance", () => {
    // Manila to Cebu City is roughly 570 km.
    const km = distanceKm({ lat: 14.5995, lng: 120.9842 }, { lat: 10.3157, lng: 123.8854 });
    expect(km).toBeGreaterThan(550);
    expect(km).toBeLessThan(590);
  });

  it("formats metres and kilometres", () => {
    expect(formatDistance(0.42)).toBe("420 m");
    expect(formatDistance(3.456)).toBe("3.5 km");
    expect(formatDistance(42.4)).toBe("42 km");
  });
});
