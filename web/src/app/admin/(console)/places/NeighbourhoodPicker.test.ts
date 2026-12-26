import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NeighbourhoodPicker } from "./NeighbourhoodPicker";

const base = { options: [], suggestions: [], value: "", onChange() {}, canAdd: true, legacyArea: "" };
const render = (props: object) => renderToStaticMarkup(createElement(NeighbourhoodPicker, { ...base, ...props }));

describe("NeighbourhoodPicker", () => {
  it("asks for a city first, with the list disabled", () => {
    const html = render({});
    expect(html).toContain("Pick a city first");
    expect(html).toContain("disabled");
  });
  it("lists the city's neighbourhoods and the suggestions", () => {
    const html = render({ cityName: "Pasay", options: [{ id: "1", name: "Libertad", aliases: [] }], suggestions: ["Malibay"] });
    expect(html).toContain("Libertad");
    expect(html).toMatch(/<optgroup label="Suggestions"><option value="new:Malibay">Malibay/);
    expect(html).not.toContain("Pick a city first");
    expect(html).not.toContain("disabled");
  });
  it("says so when the city has none, and never posts another city's neighbourhood", () => {
    const html = render({ cityName: "Pasay", value: "from-pasig" });
    expect(html).toContain("None yet in Pasay");
    expect(html).not.toContain("from-pasig");
  });
});
