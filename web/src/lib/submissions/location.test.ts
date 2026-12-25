import { describe, expect, it } from "vitest";
import { inPhilippines, isShortMapsLink, parseLocation } from "./location";

describe("parseLocation", () => {
  it.each([
    ["9.7869, 126.1563", { lat: 9.7869, lng: 126.1563 }],
    ["9.7869,126.1563", { lat: 9.7869, lng: 126.1563 }],
    ["  9.7869 126.1563 ", { lat: 9.7869, lng: 126.1563 }],
    ["-9.5, 126", { lat: -9.5, lng: 126 }],
  ])("reads coordinates from %j", (raw, expected) => {
    expect(parseLocation(raw)).toEqual(expected);
  });

  it("prefers the place pin over the map centre in a Google Maps place URL", () => {
    const url = "https://www.google.com/maps/place/Bahay+Kape/@9.80,126.10,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d9.7869!4d126.1563";
    expect(parseLocation(url)).toEqual({ lat: 9.7869, lng: 126.1563 });
  });

  it("reads the map centre when there is no pin", () => {
    expect(parseLocation("https://www.google.com/maps/@9.7869,126.1563,15z")).toEqual({ lat: 9.7869, lng: 126.1563 });
  });

  it.each([
    "https://maps.google.com/?q=9.7869,126.1563",
    "https://www.google.com/maps?ll=9.7869,126.1563&z=15",
    "https://www.google.com/maps/search/?api=1&query=9.7869%2C126.1563",
    "google.com/maps/dir/?api=1&destination=9.7869,126.1563",
  ])("reads the query parameter in %s", (url) => {
    expect(parseLocation(url)).toEqual({ lat: 9.7869, lng: 126.1563 });
  });

  it("returns null for anything else", () => {
    expect(parseLocation("")).toBeNull();
    expect(parseLocation("near the church")).toBeNull();
    expect(parseLocation("https://example.com/@9.7869,126.1563")).toBeNull();
    expect(parseLocation("https://www.google.com/maps/place/Somewhere")).toBeNull();
    expect(parseLocation("999, 999")).toBeNull();
    expect(parseLocation("https://www.google.com/maps/place/%E0%A4%A")).toBeNull();
  });
});

describe("isShortMapsLink / inPhilippines", () => {
  it("spots links that only redirect", () => {
    expect(isShortMapsLink("https://maps.app.goo.gl/abc123")).toBe(true);
    expect(isShortMapsLink("goo.gl/maps/abc")).toBe(true);
    expect(isShortMapsLink("https://www.google.com/maps/@9.7,126.1,15z")).toBe(false);
    expect(isShortMapsLink("9.7, 126.1")).toBe(false);
  });

  it("bounds to the Philippines", () => {
    expect(inPhilippines({ lat: 9.78, lng: 126.15 })).toBe(true);
    expect(inPhilippines({ lat: 14.6, lng: 121 })).toBe(true);
    expect(inPhilippines({ lat: 35.6, lng: 139.7 })).toBe(false);
    expect(inPhilippines({ lat: -33, lng: 151 })).toBe(false);
  });
});
