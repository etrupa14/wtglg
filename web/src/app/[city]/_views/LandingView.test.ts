import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Landing } from "@/lib/seo/landing";
import { buildStory } from "@/lib/seo/story";
import { getTopic } from "@/lib/topics";
import type { Photo, Place } from "@/lib/types";
import { LandingView } from "./LandingView";

/**
 * The story-style landing page, rendered to HTML: text only (no <img>, no photo box, no placeholder), a numbered list
 * of the places that have a "why we like it" line, the others in one "Also around here" line, and JSON-LD without
 * images.
 */
const photo: Photo = { id: "ph", src: "https://cdn.test/public/a/480.webp", tone: "blue", ratio: 0.75, caption: "The bar", credit: "Owner", status: "approved", permitted: true };
const place = (id: string, name: string, over: Partial<Place> = {}): Place => ({
  id, slug: id, destinationSlug: "pasig", name, category: "food", tags: [], status: "approved", location: { lat: 14.56, lng: 121.08 },
  neighbourhood: { name: "Buting", slug: "buting" }, area: "", address: "", description: "", photos: [photo, { ...photo, id: `${id}-2` }],
  labels: [
    { slug: "pour-over", label: "Pour-over", icon: "coffee", group: "Coffee & craft", groupSlug: "coffee-craft", single: false, scoped: true },
    { slug: "price-mid", label: "₱₱ Mid-range", icon: null, group: "Price", groupSlug: "price", single: true, scoped: false },
  ],
  ...over,
});

function landing(places: Place[]): Landing {
  const topic = getTopic("coffee")!;
  const { entries, others } = buildStory(places, topic);
  return {
    path: "/pasig/coffee",
    city: { slug: "pasig", name: "Pasig" } as Landing["city"],
    neighbourhood: null,
    topic,
    where: "Pasig",
    title: "Coffee shops in Pasig",
    heading: "Where to have coffee in Pasig",
    intro: "Coffee around Pasig for people who care how it's brewed.",
    description: "",
    entries,
    others,
    nearby: [],
    indexable: entries.length >= 3,
    related: [{ label: "Date ideas", href: "/pasig/date-ideas", count: 4 }],
    breadcrumbs: [{ name: "Pasig", path: "/pasig" }, { name: "Coffee", path: "/pasig/coffee" }],
  };
}

const html = renderToStaticMarkup(
  createElement(LandingView, {
    landing: landing([
      place("tasa", "Tasa", { tip: "Get the Kenyan pour-over, sit by the window.", hours: "7am–6pm" }),
      place("no-note", "Quiet Corner"),
      place("kape", "Kape Dito", { description: "Roasts in-house on Tuesdays. Go then." }),
      place("yohannes", "Yohannes Cafe", { tip: "Go before 9." }),
    ]),
  }),
);

describe("story landing page", () => {
  it("has no images, photo boxes or placeholders, even when the places have photos", () => {
    expect(html).not.toMatch(/<img|<picture|background-image|pcard|strip-photo|photo-box|placeholder/i);
  });

  it("numbers only the places with a 'why we like it' line, each linked with its line and facts", () => {
    const list = html.slice(html.indexOf('<ol class="story-list"'), html.indexOf("</ol>", html.indexOf('<ol class="story-list"')));
    expect(list.match(/<li class="story-item">/g)).toHaveLength(3);
    expect(list).toContain('<a href="/pasig/tasa">Tasa</a>');
    expect(list).toContain("Get the Kenyan pour-over, sit by the window.");
    expect(list).toContain("Roasts in-house on Tuesdays."); // first sentence of the description
    expect(list).not.toContain("Go then.");
    expect(list).toContain("Buting, Pasig");
    expect(list).toContain("Pour-over");
    expect(list).toContain("7am–6pm");
    expect(list).toContain("See the place");
    expect(list).toMatch(/>01<[\s\S]*>02<[\s\S]*>03</);
    expect(list).not.toContain("Quiet Corner");
    expect(html).toMatch(/Also around here:[\s\S]*<a href="\/pasig\/no-note">Quiet Corner<\/a>/);
  });

  it("H1 and eyebrow, then 'More in Pasig'", () => {
    expect(html).toContain('<h1 class="story-title">Where to have coffee in Pasig</h1>');
    expect(html).toMatch(/class="landing-eyebrow"><svg[^>]*>[\s\S]*<\/svg>Coffee shops</);
    expect(html).toContain("More in Pasig");
  });

  it("JSON-LD: an ItemList of the numbered places (name + url, no image) and the breadcrumbs", () => {
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1];
    const [list, crumbs] = JSON.parse(json) as [{ itemListElement: Record<string, unknown>[] }, { "@type": string }];
    expect(list.itemListElement.map((i) => i.name)).toEqual(["Tasa", "Kape Dito", "Yohannes Cafe"]);
    expect(list.itemListElement.every((i) => Object.keys(i).sort().join() === "@type,name,position,url")).toBe(true);
    expect(json).not.toMatch(/"image"/);
    expect(crumbs["@type"]).toBe("BreadcrumbList");
  });
});
