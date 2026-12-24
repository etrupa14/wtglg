import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PlaceList } from "@/components/PlaceList";
import { PlaceCard } from "@/components/PlaceCard";
import { getDestination, listCategories, listDestinationParams, listPlaces } from "@/lib/data";

export async function generateStaticParams() {
  return listDestinationParams();
}

export async function generateMetadata({ params }: PageProps<"/[city]">): Promise<Metadata> {
  const destination = await getDestination((await params).city);
  return destination ? { title: destination.name, description: destination.tagline } : {};
}

export default async function DestinationPage({ params }: PageProps<"/[city]">) {
  const { city } = await params;
  const destination = await getDestination(city);
  if (!destination) notFound();
  const [places, categories] = await Promise.all([listPlaces(city), listCategories()]);

  const rows = Object.fromEntries(places.map((p) => [p.id, <PlaceCard key={p.id} place={p} destinationName={destination.name} />]));

  return (
    <div className="results">
      <header className="results-head">
        <h1 className="results-title">{destination.name}</h1>
        <p className="results-sub">
          {destination.placeCount} places · <Link href="/" className="change">Change</Link>
        </p>
      </header>
      <Suspense fallback={<ul className="feed">{Object.values(rows)}</ul>}>
        <PlaceList places={places} categories={categories}>{rows}</PlaceList>
      </Suspense>
    </div>
  );
}
