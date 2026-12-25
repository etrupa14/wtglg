import { describe, expect, it } from "vitest";
import { normalizeAddress, normalizeName, slugify, uniqueSlug } from "./normalize";

describe("normalizeName", () => {
  it("lowercases, strips accents and punctuation", () => {
    expect(normalizeName("Las Cabañas Beach!")).toBe("las cabanas");
    expect(normalizeName("Lola's  Kinilaw   Stall")).toBe("lolas kinilaw stall");
  });

  it("drops filler words so spelling variants compare equal", () => {
    const keys = ["Bahay Kape", "Bahay Café", "The Bahay Coffee Shop", "BAHAY  CAFE & Restaurant"].map(normalizeName);
    expect(new Set(keys)).toEqual(new Set(["bahay"]));
    expect(normalizeName("Pancit & Palms")).toBe("pancit palms");
  });

  it("keeps the name when everything in it is filler", () => {
    expect(normalizeName("The Coffee Bar")).toBe("the coffee bar");
    expect(normalizeName("Café")).toBe("cafe");
  });

  it("never returns a non-empty name as empty", () => {
    expect(normalizeName("&")).not.toBe("");
    expect(normalizeName("")).toBe("");
  });
});

describe("normalizeAddress", () => {
  it("expands abbreviations and drops country and postcode", () => {
    expect(normalizeAddress("123 Rizal St., Brgy. San Jose, El Nido, Palawan 5313, Philippines")).toBe(
      "123 rizal street barangay san jose el nido palawan",
    );
  });
  it("is empty for empty input", () => {
    expect(normalizeAddress("  ")).toBe("");
  });
});

describe("slugify", () => {
  it("makes url-safe slugs", () => {
    expect(slugify("Las Cabañas Beach")).toBe("las-cabanas-beach");
    expect(slugify("Pancit & Palms")).toBe("pancit-and-palms");
    expect(slugify("  --Hello__World--  ")).toBe("hello-world");
  });
  it("drops a redundant trailing destination", () => {
    expect(slugify("Bahay Kape Siargao", "siargao")).toBe("bahay-kape");
    expect(slugify("Siargao", "siargao")).toBe("siargao");
  });
  it("falls back when nothing is left", () => {
    expect(slugify("???")).toBe("place");
  });
  it("caps the length", () => {
    expect(slugify("a".repeat(200)).length).toBeLessThanOrEqual(80);
  });
});

describe("uniqueSlug", () => {
  it("returns the base when free, else a numeric suffix", async () => {
    expect(await uniqueSlug("cafe", () => false)).toBe("cafe");
    const taken = new Set(["cafe", "cafe-2"]);
    expect(await uniqueSlug("cafe", (s) => taken.has(s))).toBe("cafe-3");
  });
  it("supports async lookups and gives up eventually", async () => {
    expect(await uniqueSlug("a", async (s) => s === "a")).toBe("a-2");
    await expect(uniqueSlug("a", () => true)).rejects.toThrow(/free slug/);
  });
});
