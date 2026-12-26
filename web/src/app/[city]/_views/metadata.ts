import "server-only";
import type { Metadata } from "next";
import type { DestinationSummary } from "@/lib/data";
import type { Landing } from "@/lib/seo/landing";
import type { Place } from "@/lib/types";
import { kindTopic } from "@/lib/topics";
import { placeArea, placeKind, placeWhere, topicSubject } from "@/lib/where";

const clip = (s: string, max = 160) => (s.length > max ? `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : s);

/** "Yohannes Cafe, coffee shop in Buting, Pasig", or "Name, Buting, Pasig" when its tags don't say what it is (+ " — wtggrlg" from the layout). Description: ours, or one line in the voice. */
export function placeMetadata(place: Place, destination: DestinationSummary): Metadata {
  const path = `/${destination.slug}/${place.slug}`;
  const kind = kindTopic(topicSubject(place))?.kind.toLowerCase();
  const title = `${place.name}, ${kind ? `${kind} in ` : ""}${placeWhere(place, destination.name)}`;
  const area = placeArea(place);
  const description = clip(
    place.description.trim() ||
      `${placeKind(place)} around ${area ? `${area}, ${destination.name}` : destination.name}. ${place.tip?.trim() ? place.tip.trim() : "A spot we like, from people who live here."}`,
  );
  // The share image is the generated card (opengraph-image.tsx), which uses a permitted cover photo when there is one.
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", title, description, url: path, siteName: "wtggrlg" },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Indexable from 3 places; fewer: noindex, follow (and not in the sitemap). */
export function landingMetadata(landing: Landing): Metadata {
  return {
    title: landing.title,
    description: clip(landing.description),
    alternates: { canonical: landing.path },
    robots: landing.indexable ? undefined : { index: false, follow: true },
    openGraph: { type: "website", title: landing.title, description: clip(landing.description), url: landing.path, siteName: "wtggrlg" },
    twitter: { card: "summary_large_image", title: landing.title, description: clip(landing.description) },
  };
}
