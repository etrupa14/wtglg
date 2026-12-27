import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { WhereTo } from "@/components/WhereTo";
import { listDestinations, listNeighbourhoodOptions } from "@/lib/data";
import { siteJsonLd } from "@/lib/seo/structured-data";

// The one address of this page, whatever is after the "?".
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const [destinations, neighbourhoods] = await Promise.all([listDestinations(), listNeighbourhoodOptions()]);
  const popular = [...destinations].sort((a, b) => b.placeCount - a.placeCount).slice(0, 4);

  return (
    <section className="hero">
      <JsonLd data={siteJsonLd()} />
      <h1 className="hero-title">Where to?</h1>
      <p className="hero-sub">Good spots around here, from people who live here.</p>
      <WhereTo destinations={destinations} popular={popular} neighbourhoods={neighbourhoods} />
    </section>
  );
}
