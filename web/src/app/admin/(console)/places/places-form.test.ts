import { describe, expect, it } from "vitest";
import { parseLatLng, splitPastedCoordinates } from "./coordinates";
import { createFormSchema, formObject, listFilterSchema } from "./schemas";

describe("parseLatLng", () => {
  it("reads what Google Maps copies", () => {
    expect(parseLatLng("9.7869, 126.1563")).toEqual({ lat: 9.7869, lng: 126.1563 });
    expect(parseLatLng("  -8.5 ,126  ")).toEqual({ lat: -8.5, lng: 126 });
    expect(parseLatLng("9.78 126.15")).toEqual({ lat: 9.78, lng: 126.15 });
  });
  it("reads a maps URL with @lat,lng", () => {
    expect(parseLatLng("https://www.google.com/maps/place/Foo/@9.7869,126.1563,17z")).toEqual({ lat: 9.7869, lng: 126.1563 });
  });
  it("rejects junk and out-of-range pairs", () => {
    expect(parseLatLng("hello")).toBeNull();
    expect(parseLatLng("95, 126")).toBeNull();
    expect(parseLatLng("9.7")).toBeNull();
  });
});

describe("splitPastedCoordinates", () => {
  it("splits a pair pasted into lat when lng is empty, and otherwise leaves values alone", () => {
    expect(splitPastedCoordinates({ lat: "9.7, 126.1", lng: "" })).toEqual({ lat: "9.7", lng: "126.1" });
    expect(splitPastedCoordinates({ lat: "9.7, 126.1", lng: "5" })).toEqual({ lat: "9.7, 126.1", lng: "5" });
    expect(splitPastedCoordinates({ lat: "9.7" })).toEqual({ lat: "9.7" });
  });
});

const base = {
  destinationId: "11111111-1111-4111-8111-111111111111",
  categoryId: "22222222-2222-4222-8222-222222222222",
  name: "  Bahay Kape ",
  lat: "9.7869",
  lng: "126.1563",
};

describe("createFormSchema", () => {
  it("trims, coerces coordinates, defaults optional text and checkboxes", () => {
    const r = createFormSchema.parse(base);
    expect(r).toMatchObject({ name: "Bahay Kape", lat: 9.7869, lng: 126.1563, tip: "", isHiddenGem: false, intent: "pending" });
  });
  it("accepts a pasted pair through formObject", () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ ...base, lat: "9.7869, 126.1563", lng: "" })) fd.set(k, v);
    expect(createFormSchema.parse(formObject(fd))).toMatchObject({ lat: 9.7869, lng: 126.1563 });
  });
  it("reports per-field errors", () => {
    const r = createFormSchema.safeParse({ ...base, name: " ", lat: "abc", lng: "200", categoryId: "" });
    expect(r.success).toBe(false);
    const fields = new Set(r.error?.issues.map((i) => i.path[0]));
    expect(fields).toEqual(new Set(["name", "lat", "lng", "categoryId"]));
  });
  it("only accepts the two known intents", () => {
    expect(createFormSchema.safeParse({ ...base, intent: "merge" }).success).toBe(false);
    expect(createFormSchema.parse({ ...base, intent: "approve", isHiddenGem: "on" })).toMatchObject({ intent: "approve", isHiddenGem: true });
  });
});

describe("listFilterSchema", () => {
  it("falls back instead of throwing on bad query strings", () => {
    expect(listFilterSchema.parse({ q: "x".repeat(500), status: "bogus", page: "-4", destination: "nope" })).toEqual({
      q: "",
      destination: undefined,
      category: undefined,
      status: undefined,
      page: 1,
    });
  });
});
