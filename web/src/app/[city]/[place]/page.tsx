import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getPlaceRedirect, listPlaceParams } from "@/lib/data";
import { LandingView } from "../_views/LandingView";
import { landingMetadata, placeMetadata } from "../_views/metadata";
import { PlaceView } from "../_views/PlaceView";
import { resolveCityPath } from "../_views/resolve";

/**
 * `/<city>/<x>`: a place (`/pasig/yohannes-cafe`), a topic landing page (`/pasig/coffee`) or a neighbourhood page
 * (`/pasig/buting`). See ../_views/resolve.ts for the order and src/lib/slugs.ts for why they never collide.
 */
export async function generateStaticParams() {
  return listPlaceParams();
}

export async function generateMetadata({ params }: PageProps<"/[city]/[place]">): Promise<Metadata> {
  const { city, place: slug } = await params;
  const found = await resolveCityPath(city, slug);
  if (!found) return {};
  return found.kind === "place" ? placeMetadata(found.place, found.destination) : landingMetadata(found.landing);
}

export default async function CityPathPage({ params }: PageProps<"/[city]/[place]">) {
  const { city, place: slug } = await params;
  // "Where to go in Pasig" is the city page itself: one URL, no duplicate.
  if (slug === "where-to-go") permanentRedirect(`/${city}`);
  const found = await resolveCityPath(city, slug);
  if (!found) {
    // A renamed or merged place keeps its old URL working.
    const moved = await getPlaceRedirect(city, slug);
    if (moved) permanentRedirect(`/${moved.destinationSlug}/${moved.slug}`);
    notFound();
  }
  return found.kind === "place" ? <PlaceView place={found.place} destination={found.destination} /> : <LandingView landing={found.landing} />;
}
