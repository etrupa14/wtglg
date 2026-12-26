import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { MapPin } from "lucide-react";
import { PlaceCard } from "@/components/PlaceCard";
import { PoseWtg } from "@/components/brand/Poses";
import { TopicIcon } from "@/components/TopicIcon";
import { getDestination, getNeighbourhood, getNeighbourhoodCentre, getPlace, listDestinations, listNearbyPlaces, listPlaces, placeCategoryName } from "@/lib/data";
import { travelEstimate } from "@/lib/maps";
import { INTENTS, getIntent, getTopic, matchesTopic } from "@/lib/topics";
import { topicSubject } from "@/lib/where";
import { NearMe } from "./NearMe";

export const metadata: Metadata = { title: "Near me", robots: { index: false, follow: true } };

/** How far intent results reach from a city or neighbourhood, straight line. */
const RADIUS_KM = 15;

/**
 * Intent results ("Coffee", "Gig", ...), nearest first, across city borders: the city is a filter, not a gate.
 * - `?from=pasig`, `?from=pasig/buting` or `?from=pasig/<place>`: from a city centre, a neighbourhood or a place, on
 *   the server (PostGIS), shareable.
 * - no `from`: from the visitor's location, which is read in the browser and never sent to us (NearMe).
 * `?intent=` picks the topic (home buttons), `?city=` narrows to one city.
 */
export default function NearPage({ searchParams }: PageProps<"/near">) {
  return (
    <div className="results">
      <Suspense fallback={<header className="results-head"><AreaChip label="Near you" /><h1 className="results-title">Near you</h1></header>}>
        <NearResults searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function origin(from: string): Promise<{ at: { lat: number; lng: number }; label: string; citySlug: string } | null> {
  const [citySlug, second, ...rest] = from.split("/");
  if (!citySlug || rest.length) return null;
  const city = await getDestination(citySlug);
  if (!city) return null;
  if (!second) return { at: city.center, label: city.name, citySlug };
  const hood = await getNeighbourhood(citySlug, second);
  if (hood) {
    const centre = await getNeighbourhoodCentre(citySlug, second);
    return centre ? { at: centre, label: `${hood.name}, ${city.name}`, citySlug } : null;
  }
  const place = await getPlace(citySlug, second);
  return place ? { at: place.location, label: place.name, citySlug } : null;
}

/** "Near you · change" / "Around Pasig · change": where the results are from, and a way to pick another area (home, intent kept). */
function AreaChip({ label, intent }: { label: string; intent?: string }) {
  return (
    <p className="near-chip">
      <MapPin aria-hidden />
      <span>{label}</span>
      <span aria-hidden>·</span>
      <Link href={intent ? `/?${new URLSearchParams({ intent })}` : "/"} className="change">change<span className="live"> area</span></Link>
    </p>
  );
}

function IntentChips({ current, extra }: { current?: string; extra: Record<string, string> }) {
  return (
    <nav className="near-intents" aria-label="What are you after?">
      {INTENTS.map((i) => (
        <Link key={i.key} href={`/near?${new URLSearchParams({ ...extra, intent: i.key })}`} className="filter" aria-current={i.key === current ? "true" : undefined} replace>
          <TopicIcon icon={i.icon} />
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

async function NearResults({ searchParams }: { searchParams: PageProps<"/near">["searchParams"] }) {
  const sp = await searchParams;
  const intent = getIntent(one(sp.intent));
  const topic = getTopic(intent?.topic ?? "where-to-go")!;
  const from = one(sp.from);

  if (!from) {
    const [places, destinations] = await Promise.all([listPlaces(), listDestinations()]);
    const names = Object.fromEntries(destinations.map((d) => [d.slug, d.name]));
    return (
      <>
        <header className="results-head">
          <AreaChip label="Near you" intent={intent?.key} />
          <h1 className="results-title">{intent ? `${intent.label}, near you` : "Near you"}</h1>
          <IntentChips current={intent?.key} extra={{}} />
        </header>
        <NearMe places={places} destinationNames={names} intent={intent?.key ?? null} />
      </>
    );
  }

  const start = await origin(from);
  if (!start) {
    return (
      <div className="brand-moment">
        <PoseWtg height={96} />
        <p className="results-sub">We don&apos;t know that spot. <Link href="/" className="change">Pick a city</Link></p>
      </div>
    );
  }
  const [nearby, destinations] = await Promise.all([listNearbyPlaces(start.at, { radiusKm: RADIUS_KM, limit: 150 }), listDestinations()]);
  const cityName = new Map(destinations.map((d) => [d.slug, d.name]));
  const matching = nearby.filter((n) => n.place.slug !== from.split("/")[1] && matchesTopic(topic, topicSubject(n.place)));
  const cities = [...new Map(matching.map((n) => [n.place.destinationSlug, cityName.get(n.place.destinationSlug) ?? n.place.destinationSlug])).entries()];
  const cityFilter = one(sp.city);
  const shown = cityFilter ? matching.filter((n) => n.place.destinationSlug === cityFilter) : matching;
  const base = { from, ...(intent ? { intent: intent.key } : {}) };

  return (
    <>
      <header className="results-head">
        <AreaChip label={`Around ${start.label}`} intent={intent?.key} />
        <h1 className="results-title">{intent ? `${intent.label} near ${start.label}` : `Around ${start.label}`}</h1>
        <p className="near-from">Nearest first, as the crow flies, across city lines.</p>
        <IntentChips current={intent?.key} extra={{ from }} />
        {cities.length > 1 && (
          <nav className="near-cities" aria-label="Filter by city">
            <Link href={`/near?${new URLSearchParams(base)}`} className="filter" aria-current={!cityFilter ? "true" : undefined} replace scroll={false}>All</Link>
            {cities.map(([slug, name]) => (
              <Link key={slug} href={`/near?${new URLSearchParams({ ...base, city: slug })}`} className="filter" aria-current={cityFilter === slug ? "true" : undefined} replace scroll={false}>
                Only {name}
              </Link>
            ))}
          </nav>
        )}
      </header>
      {shown.length ? (
        <ul className="feed">
          {shown.map(({ place, km }) => {
            const t = travelEstimate(km);
            return (
              <PlaceCard
                key={place.id}
                place={place}
                destinationName={cityName.get(place.destinationSlug) ?? place.destinationSlug}
                detail={[placeCategoryName(place), `${t.distance} · ${t.time}`, place.destinationSlug !== start.citySlug ? cityName.get(place.destinationSlug) : undefined].filter(Boolean).join(" · ")}
              />
            );
          })}
        </ul>
      ) : (
        <div className="empty">
          <PoseWtg height={110} />
          <p className="body-sm">
            Nothing like that within {RADIUS_KM} km yet. Know a good one? <Link href="/suggest">Suggest it.</Link>
          </p>
        </div>
      )}
    </>
  );
}
