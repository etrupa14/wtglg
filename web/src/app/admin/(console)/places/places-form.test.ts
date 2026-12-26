import { describe, expect, it } from "vitest";
import { googleMapsPinUrl, looksLikeLink, nameFromMapsUrl, parseLatLng, splitPastedCoordinates } from "./coordinates";
import { MAX_TAGS, createFormSchema, editFormSchema, formObject, listFilterSchema } from "./schemas";

describe("parseLatLng", () => {
  it("reads what Google Maps copies", () => {
    expect(parseLatLng("9.7869, 126.1563")).toEqual({ lat: 9.7869, lng: 126.1563 });
    expect(parseLatLng("  -8.5 ,126  ")).toEqual({ lat: -8.5, lng: 126 });
    expect(parseLatLng("9.78 126.15")).toEqual({ lat: 9.78, lng: 126.15 });
  });
  it("reads a maps URL with @lat,lng", () => {
    expect(parseLatLng("https://www.google.com/maps/place/Foo/@9.7869,126.1563,17z")).toEqual({ lat: 9.7869, lng: 126.1563 });
  });
  it("takes the place's own pin, not the map centre a street away", () => {
    const link = "https://www.google.com/maps/place/Yohannes+Cafe/@14.5537872,121.0664237,19z/data=!4m6!3m5!1s0x3397c9000a291caf:0xca153400a74884b2!8m2!3d14.5543066!4d121.0665906!16s%2Fg%2F11wnf8xd0f!18m1!1e1?entry=tts";
    expect(parseLatLng(link)).toEqual({ lat: 14.5543066, lng: 121.0665906 });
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

describe("tags field", () => {
  it("reads the chips' hidden field: comma-separated slugs, trimmed and de-duplicated, empty = none", () => {
    expect(createFormSchema.parse({ ...base, tags: "parking, small,,parking" }).tags).toEqual(["parking", "small"]);
    expect(createFormSchema.parse({ ...base, tags: "" }).tags).toEqual([]);
    expect(createFormSchema.parse(base).tags).toEqual([]);
  });
  it("rejects anything that isn't a slug, and too many", () => {
    expect(createFormSchema.safeParse({ ...base, tags: "Parking!" }).error?.issues[0].path[0]).toBe("tags");
    const many = Array.from({ length: MAX_TAGS + 1 }, (_, i) => `t${i}`).join(",");
    expect(createFormSchema.safeParse({ ...base, tags: many }).success).toBe(false);
  });
  it("on edit, a missing field means leave tags alone and an empty one means clear them", () => {
    const edit = { id: "33333333-3333-4333-8333-333333333333", categoryId: base.categoryId, name: "X", lat: "9", lng: "126" };
    expect(editFormSchema.parse(edit).tags).toBeUndefined();
    expect(editFormSchema.parse({ ...edit, tags: "" }).tags).toEqual([]);
    expect(editFormSchema.parse({ ...edit, tags: "intimate" }).tags).toEqual(["intimate"]);
  });
  it("asks for a category when no chip is picked", () => {
    const { categoryId: _omit, ...rest } = base;
    void _omit;
    expect(createFormSchema.safeParse(rest).error?.issues.find((i) => i.path[0] === "categoryId")?.message).toBe("Choose a category.");
  });
});

describe("nameFromMapsUrl", () => {
  it("reads the place name from a /maps/place/ link", () => {
    expect(nameFromMapsUrl("https://www.google.com/maps/place/Yohannes+Cafe/@14.6091,121.0223,17z/data=!3m1")).toBe("Yohannes Cafe");
    expect(nameFromMapsUrl("https://www.google.com/maps/place/Caf%C3%A9+%C3%91o%C3%B1o/@9.7,126.1,17z")).toBe("Café Ñoño");
    expect(nameFromMapsUrl("https://maps.google.com/maps/place/Bahay%20Kape?entry=ttu")).toBe("Bahay Kape");
  });
  it("ignores links without a name, and coordinate 'names'", () => {
    expect(nameFromMapsUrl("https://www.google.com/maps/@9.7,126.1,15z")).toBeNull();
    expect(nameFromMapsUrl("https://www.google.com/maps/place/9.7869,126.1563/@9.7869,126.1563,17z")).toBeNull();
    expect(nameFromMapsUrl("https://www.google.com/maps/place/9%C2%B047'12.8%22N+126%C2%B009'22.7%22E/@9.78,126.15,17z")).toBeNull();
    expect(nameFromMapsUrl("https://maps.app.goo.gl/abc123")).toBeNull();
    expect(nameFromMapsUrl("https://www.google.com/maps/place/%E0%A4%A/")).toBeNull(); // bad escape
    expect(nameFromMapsUrl("9.7869, 126.1563")).toBeNull();
  });
});

describe("location helpers", () => {
  it("tells pasted links from typed coordinates", () => {
    expect(looksLikeLink("https://maps.app.goo.gl/abc")).toBe(true);
    expect(looksLikeLink("maps.app.goo.gl/abc")).toBe(true);
    expect(looksLikeLink("9.7869, 126.1563")).toBe(false);
  });
  it("links a pin to Google Maps", () => {
    expect(googleMapsPinUrl(9.7869, 126.1563)).toBe("https://www.google.com/maps/search/?api=1&query=9.7869,126.1563");
  });
});
