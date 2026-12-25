import { WhereTo } from "@/components/WhereTo";
import { listDestinations } from "@/lib/data";

export default async function HomePage() {
  const destinations = await listDestinations();
  const popular = [...destinations].sort((a, b) => b.placeCount - a.placeCount).slice(0, 4);

  return (
    <section className="hero">
      <h1 className="hero-title">Where to?</h1>
      <p className="hero-sub">Places in the Philippines, picked by people who’ve been.</p>
      <WhereTo destinations={destinations} popular={popular} />
    </section>
  );
}
