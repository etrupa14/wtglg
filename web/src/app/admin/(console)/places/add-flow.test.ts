import { describe, expect, it } from "vitest";
import type { FacebookPageDetails } from "@/lib/imports/facebook";
import { EMPTY_PREFILL, prefillFromPage } from "./add-flow";
import { applyLocationField, parseLatLng } from "./coordinates";
import { checkPageLink } from "./page-link";

const page: FacebookPageDetails = {
  name: "  Bahay Kape ",
  description: "Coffee by the sea.",
  address: "",
  pin: "9.7869, 126.1563",
  phone: "0917 123 4567",
  website: "",
  hours: "Daily 07:00-21:00",
  facebook: "https://facebook.com/bahaykape",
  categoryHint: "Coffee Shop",
};

describe("prefillFromPage", () => {
  it("keeps only the non-empty fields and says which came from Facebook", () => {
    const r = prefillFromPage(page);
    expect(r.values).toEqual({ name: "Bahay Kape", description: "Coffee by the sea.", phone: "0917 123 4567", hours: "Daily 07:00-21:00", location: "9.7869, 126.1563" });
    expect(r.fromFacebook).toEqual(["name", "description", "phone", "hours", "location"]);
    expect(r.categoryHint).toBe("Coffee Shop");
  });
  it("is empty when the fetch isn't set up or failed", () => {
    expect(prefillFromPage(null)).toBe(EMPTY_PREFILL);
    expect(EMPTY_PREFILL.fromFacebook).toEqual([]);
  });
  it("the pin it produces is read by the Location box", () => {
    expect(parseLatLng(prefillFromPage(page).values.location!)).toEqual({ lat: 9.7869, lng: 126.1563 });
  });
});

describe("checkPageLink (step 1)", () => {
  it("accepts a Page link in its common spellings and gives the identifier used for the duplicate check", () => {
    for (const link of ["https://www.facebook.com/BahayKape", "m.facebook.com/BahayKape/?mibextid=x", "https://fb.com/bahaykape", "web.facebook.com/bahaykape"]) {
      expect(checkPageLink(link)).toMatchObject({ ok: true, ref: expect.stringMatching(/bahaykape/i), identifier: "facebook.com/bahaykape" });
    }
    expect(checkPageLink("https://www.facebook.com/pages/Some-Cafe/1234567890")).toMatchObject({ ok: true, identifier: "facebook.com/pages/1234567890" });
  });
  it("sends posts, groups, profiles to the page-link message", () => {
    const msg = "Paste the business's Facebook page link (not a post or group).";
    for (const link of ["https://facebook.com/groups/1234/", "https://facebook.com/bahaykape/posts/99", "https://facebook.com/bahaykape/photos/1", "https://facebook.com/people/Jo/100012345678", "https://facebook.com/watch/?v=1", "https://facebook.com/"]) {
      expect(checkPageLink(link)).toEqual({ ok: false, message: msg });
    }
  });
  it("says so when it isn't Facebook at all", () => {
    expect(checkPageLink("https://instagram.com/x")).toMatchObject({ ok: false, message: expect.stringContaining("isn't a Facebook link") });
    expect(checkPageLink("hello there")).toMatchObject({ ok: false });
  });
});

describe("Location box", () => {
  it("reads Google Maps link variants", () => {
    expect(parseLatLng("https://www.google.com/maps/place/X/data=!3d9.7869!4d126.1563")).toEqual({ lat: 9.7869, lng: 126.1563 });
    expect(parseLatLng("https://maps.google.com/?q=9.7869,126.1563")).toEqual({ lat: 9.7869, lng: 126.1563 });
  });
  it("splits the location box into lat and lng, or blanks them so the server reports it", () => {
    expect(applyLocationField({ location: "9.7, 126.1" })).toMatchObject({ lat: "9.7", lng: "126.1" });
    expect(applyLocationField({ location: "nowhere" })).toMatchObject({ lat: "", lng: "" });
    expect(applyLocationField({ location: "9.7, 126.1", lat: "5" })).toEqual({ location: "9.7, 126.1", lat: "5" });
  });
});
