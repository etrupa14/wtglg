/**
 * JSON-LD (schema.org) for place and landing pages. Pure: built from the public Place shape, absolute URLs only.
 * Images: only photos we hold rights to (Photo.permitted, see ./photo-rights); otherwise no image at all.
 */
import { LEGAL } from "../legal";
import { absoluteUrl } from "../site";
import { CAFE_TAGS, matchesTopic } from "../topics";
import type { Photo, Place } from "../types";
import { placeArea, placeTagSlugs } from "../where";

export type JsonLd = Record<string, unknown>;

const SITE_LONG_NAME = "Where to go, get ready, let's go";

type City = { name: string; slug: string; province: string };

/** The schema.org LocalBusiness subtype for a place, from its category and tags. */
export function businessType(place: Pick<Place, "category" | "labels">): string {
  const subject = { category: place.category, tagSlugs: placeTagSlugs(place) };
  const has = (...slugs: string[]) => slugs.some((s) => subject.tagSlugs.includes(s));
  switch (place.category) {
    case "food":
      return matchesTopic({ rule: { categories: ["food"], anyTags: CAFE_TAGS } }, { ...subject, tagSlugs: subject.tagSlugs.filter((t) => t !== "chain") }) ? "CafeOrCoffeeShop" : "Restaurant";
    case "sports":
      return has("weights-gym-floor", "functional-training", "boxing-muay-thai", "climbing") ? "ExerciseGym" : "SportsActivityLocation";
    case "clothing":
      return "ClothingStore";
    case "events":
      return has("craft-beer", "craft-cocktails", "natural-wine", "full-bar", "speakeasy") && !has("standing-room", "intimate-room", "gig-calendar-online") ? "BarOrPub" : "MusicVenue";
    default:
      return "LocalBusiness";
  }
}

/** The first photo we may hand to search engines and social cards (main photo first), or undefined. */
export function permittedCover(place: Pick<Place, "photos">): Photo | undefined {
  return place.photos.find((p) => p.permitted && p.src && /^https?:\/\//.test(p.src));
}

export function placeJsonLd(place: Place, city: City, url: string): JsonLd {
  const images = place.photos.filter((p) => p.permitted && p.src && /^https?:\/\//.test(p.src)).map((p) => p.src!);
  const area = placeArea(place);
  return {
    "@context": "https://schema.org",
    "@type": businessType(place),
    "@id": `${url}#place`,
    name: place.name,
    url,
    ...(place.description ? { description: place.description } : {}),
    ...(images.length ? { image: images.slice(0, 6) } : {}),
    address: {
      "@type": "PostalAddress",
      ...(place.address ? { streetAddress: place.address } : {}),
      addressLocality: area ? `${area}, ${city.name}` : city.name,
      addressRegion: city.province,
      addressCountry: "PH",
    },
    geo: { "@type": "GeoCoordinates", latitude: place.location.lat, longitude: place.location.lng },
    hasMap: `https://www.google.com/maps/search/?api=1&query=${place.location.lat},${place.location.lng}`,
    ...(place.phone ? { telephone: place.phone } : {}),
    ...(place.website ? { sameAs: [place.website] } : {}),
    ...(place.labels.length ? { keywords: place.labels.map((l) => l.label).join(", ") } : {}),
  };
}

/** Who we are, for the home and About pages: the site's name, what it is short for, the logo and how to reach us. */
export function siteJsonLd(): JsonLd[] {
  const home = absoluteUrl("/");
  const publisher = `${home}#organization`;
  return [
    { "@context": "https://schema.org", "@type": "WebSite", "@id": `${home}#website`, name: "wtggrlg", alternateName: SITE_LONG_NAME, url: home, inLanguage: "en", publisher: { "@id": publisher } },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": publisher,
      name: "wtggrlg",
      alternateName: SITE_LONG_NAME,
      url: home,
      logo: absoluteUrl("/icons/icon-512.png"),
      description: "A small list of good spots, kept by people who live around here.",
      email: LEGAL.contactEmail,
    },
  ];
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: item.url })),
  };
}

/** The places of a story-style landing page, in order: name and URL only (these pages carry no photos). */
export function itemListJsonLd(name: string, url: string, items: { name: string; url: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, url: item.url, name: item.name })),
  };
}

/** For a `<script type="application/ld+json">`: `<` escaped so a value can never close the tag. */
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
