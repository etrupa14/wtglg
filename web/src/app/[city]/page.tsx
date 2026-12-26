import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MoreIn } from "@/components/MoreIn";
import { PlaceList } from "@/components/PlaceList";
import { PlaceCard } from "@/components/PlaceCard";
import { getDestination, listCategories, listCityNeighbourhoods, listDestinationParams, listPlaces } from "@/lib/data";
import { TOPICS, matchesTopic } from "@/lib/topics";
import { topicSubject } from "@/lib/where";

export async function generateStaticParams() {
  return listDestinationParams();
}

export async function generateMetadata({ params }: PageProps<"/[city]">): Promise<Metadata> {
  const destination = await getDestination((await params).city);
  if (!destination) return {};
  const description = `Good spots in ${destination.name}, from people who live here.`;
  return { title: `Where to go in ${destination.name}`, description, alternates: { canonical: `/${destination.slug}` }, openGraph: { title: destination.name, description, url: `/${destination.slug}` } };
}

export default async function DestinationPage({ params }: PageProps<"/[city]">) {
  const { city } = await params;
  const destination = await getDestination(city);
  if (!destination) notFound();
  const [places, categories, hoods] = await Promise.all([listPlaces(city), listCategories(), listCityNeighbourhoods(city)]);
  // Links into the landing pages: neighbourhoods with places, topics with places (where-to-go is this page).
  const liveHoods = hoods.filter((n) => n.placeCount > 0);
  const liveTopics = TOPICS.filter((t) => t.slug !== "where-to-go")
    .map((t) => ({ t, count: places.filter((p) => matchesTopic(t, topicSubject(p))).length }))
    .filter((x) => x.count > 0);

  const rows = Object.fromEntries(places.map((p) => [p.id, <PlaceCard key={p.id} place={p} destinationName={destination.name} />]));

  return (
    <div className="results">
      <header className="results-head">
        <h1 className="results-title">{destination.name}</h1>
        <p className="results-sub">
          {destination.placeCount} {destination.placeCount === 1 ? "spot" : "spots"} · <Link href="/" className="change">Change</Link>
        </p>
      </header>
      <Suspense fallback={<ul className="feed">{Object.values(rows)}</ul>}>
        <PlaceList places={places} categories={categories}>{rows}</PlaceList>
      </Suspense>
      <MoreIn
        id="city-more"
        title={`More in ${destination.name}`}
        items={[
          ...liveTopics.map(({ t, count }) => ({ href: `/${destination.slug}/${t.slug}`, label: t.label, count })),
          ...liveHoods.map((n) => ({ href: `/${destination.slug}/${n.slug}`, label: n.name, count: n.placeCount })),
        ]}
      />
    </div>
  );
}
