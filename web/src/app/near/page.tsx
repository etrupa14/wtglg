import type { Metadata } from "next";
import { listDestinations, listPlaces } from "@/lib/data";
import { NearMe } from "./NearMe";

export const metadata: Metadata = { title: "Near me" };

/**
 * Places sorted by distance from the visitor. The location is read in the browser and never sent to us:
 * the approved places come down with the page and the browser orders and trims them.
 * (With a real database this becomes a POST to a nearby-places endpoint, still without logging the location.)
 */
export default async function NearPage() {
  const [places, destinations] = await Promise.all([listPlaces(), listDestinations()]);
  const names = Object.fromEntries(destinations.map((d) => [d.slug, d.name]));

  return (
    <div className="results">
      <header className="results-head">
        <h1 className="results-title">Near you</h1>
      </header>
      <NearMe places={places} destinationNames={names} />
    </div>
  );
}
