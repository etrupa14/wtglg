import Link from "next/link";
import { PlaceCard } from "@/components/PlaceCard";
import { TopicIcon } from "@/components/TopicIcon";
import { listDestinations, listNearbyPlaces, placeCategoryName } from "@/lib/data";
import { travelEstimate } from "@/lib/maps";
import { groupWhatsNext } from "@/lib/topics";
import type { Place } from "@/lib/types";
import { topicSubject } from "@/lib/where";

/** How far "What's next?" looks, straight line. Far enough to cross into the next city. */
const RADIUS_KM = 6;

/**
 * "What's next?" after a place: approved, non-chain places nearby, grouped by intent (Eat after, Coffee nearby, Catch
 * a gig, Play, Shop), up to 4 each, nearest first, including other cities. Distances are straight-line (PostGIS) and
 * times rough, so both say "~". Cached with the place lists; empty groups don't show.
 */
export async function WhatsNext({ place }: { place: Place }) {
  const [nearby, destinations] = await Promise.all([listNearbyPlaces(place.location, { radiusKm: RADIUS_KM, limit: 80, excludeId: place.id }), listDestinations()]);
  const cityName = new Map(destinations.map((d) => [d.slug, d.name]));
  const groups = groupWhatsNext(nearby.map((n) => ({ item: n, subject: topicSubject(n.place) })));
  if (!groups.length) return null;

  return (
    <section className="next" aria-labelledby="next-title">
      <h2 id="next-title" className="section-label">What&apos;s next?</h2>
      <p className="next-note">Nearby, as the crow flies. Real routes run a bit longer.</p>
      {groups.map(({ intent, items }) => (
        <div key={intent.key} className="next-group">
          <h3 className="next-group-title">
            <TopicIcon icon={intent.icon} />
            {intent.nextLabel}
          </h3>
          <ul className="feed feed-compact">
            {items.map(({ place: p, km }) => {
              const t = travelEstimate(km);
              const otherCity = p.destinationSlug !== place.destinationSlug ? cityName.get(p.destinationSlug) : undefined;
              return (
                <PlaceCard
                  key={p.id}
                  place={p}
                  destinationName={cityName.get(p.destinationSlug) ?? p.destinationSlug}
                  detail={[placeCategoryName(p), `${t.distance} · ${t.time}`, otherCity].filter(Boolean).join(" · ")}
                />
              );
            })}
          </ul>
        </div>
      ))}
      <p className="next-more">
        <Link href={`/near?${new URLSearchParams({ from: `${place.destinationSlug}/${place.slug}` })}`} className="change">More around here</Link>
      </p>
    </section>
  );
}
