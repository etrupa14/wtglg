import { describe, expect, it } from "vitest";
import { destinations } from "../../../scripts/reference-data";
import { foldNeighbourhood } from "./match";
import { SUGGESTED_NEIGHBOURHOODS, suggestedNeighbourhoods } from "./suggestions";

describe("suggested neighbourhoods", () => {
  it("covers every seeded city, and only those, without duplicates or over-long names", () => {
    expect(Object.keys(SUGGESTED_NEIGHBOURHOODS).sort()).toEqual(destinations.map((d) => d.slug).sort());
    for (const names of Object.values(SUGGESTED_NEIGHBOURHOODS)) {
      expect(names.length).toBeGreaterThan(0);
      expect(new Set(names.map(foldNeighbourhood)).size).toBe(names.length);
      expect(names.every((n) => n.length <= 60)).toBe(true);
    }
  });

  it("leaves out what the city already has, by name or alias", () => {
    const left = suggestedNeighbourhoods("pasig", [{ name: "Brgy. Buting", aliases: [] }, { name: "Kap", aliases: ["Kapitolyo"] }]);
    expect(left).not.toContain("Buting");
    expect(left).not.toContain("Kapitolyo");
    expect(left).toContain("Ugong");
  });

  it("is empty for a city it doesn't know", () => {
    expect(suggestedNeighbourhoods("somewhere", [])).toEqual([]);
  });
});
