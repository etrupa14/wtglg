import { describe, expect, it } from "vitest";
import { getTopic } from "../topics";
import type { Place } from "../types";
import { MAX_NEARBY, pickNearby } from "./nearby";

const cities = [{ slug: "pasig", name: "Pasig" }, { slug: "taguig", name: "Taguig" }];
const here = { city: "pasig", neighbourhood: "buting" };
const at = (km: number, name: string, tags: string[], hood: string | null, city = "pasig") => ({
  km,
  place: { id: name, slug: name.toLowerCase(), name, destinationSlug: city, category: "food", area: "", tags: [], photos: [], labels: tags.map((slug) => ({ slug })), neighbourhood: hood ? { slug: hood.toLowerCase(), name: hood } : null } as unknown as Place,
});
const coffee = getTopic("coffee")!;

describe("pickNearby", () => {
  it("lists the same kind of place outside the neighbourhood, across city borders, never chains", () => {
    const list = pickNearby([at(0.1, "Inside", ["pour-over"], "Buting"), at(0.6, "Tasa", ["pour-over"], "Kapitolyo"), at(0.7, "Grill", ["barkada"], "Kapitolyo"), at(0.8, "BigChain", ["pour-over", "chain"], "Kapitolyo"), at(1.8, "Brew", ["espresso-bar"], "Pinagsama", "taguig"), at(1.9, "Nowhere", ["espresso-bar"], null)], coffee, here, cities);
    expect(list.map((p) => [p.name, p.area, p.distance, p.time])).toEqual([
      ["Tasa", "Kapitolyo", "~600 m", "~7 min walk"],
      ["Brew", "Pinagsama, Taguig", "~1.8 km", "~5 min drive"],
      ["Nowhere", "Pasig", "~1.9 km", "~6 min drive"],
    ]);
    expect(list[1].href).toBe("/taguig/brew");
  });

  it("keeps a same-named neighbourhood in another city, and stays short", () => {
    expect(pickNearby([at(1, "Other", ["pour-over"], "Buting", "taguig")], coffee, here, cities)).toHaveLength(1);
    expect(pickNearby(Array.from({ length: 9 }, (_, i) => at(1, `P${i}`, ["pour-over"], "Kapitolyo")), coffee, here, cities)).toHaveLength(MAX_NEARBY);
  });
});
