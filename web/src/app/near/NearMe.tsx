"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PlaceCard } from "@/components/PlaceCard";
import { placeCategoryName } from "@/lib/categories";
import { distanceKm, formatDistance } from "@/lib/maps";
import type { Place } from "@/lib/types";

type State = { kind: "asking" } | { kind: "denied" } | { kind: "ready"; nearby: { place: Place; km: number }[] };

const RADIUS_KM = 60;

export function NearMe({ places, destinationNames }: { places: Place[]; destinationNames: Record<string, string> }) {
  const [state, setState] = useState<State>({ kind: "asking" });

  useEffect(() => {
    if (!("geolocation" in navigator)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off capability check on mount
      setState({ kind: "denied" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const here = { lat: coords.latitude, lng: coords.longitude };
        const nearby = places
          .map((place) => ({ place, km: distanceKm(here, place.location) }))
          .filter((p) => p.km <= RADIUS_KM)
          .sort((a, b) => a.km - b.km)
          .slice(0, 30);
        setState({ kind: "ready", nearby });
      },
      () => setState({ kind: "denied" }),
      { maximumAge: 300_000, timeout: 10_000 },
    );
  }, [places]);

  if (state.kind === "asking") return <p className="results-sub" role="status">Finding places around you…</p>;
  if (state.kind === "denied")
    return (
      <p className="results-sub">
        We couldn’t get your location. Allow location access, or <Link href="/" className="change">pick a destination</Link>.
      </p>
    );
  if (!state.nearby.length)
    return (
      <p className="results-sub">
        Nothing within {RADIUS_KM} km yet. We’re adding places across the Philippines. <Link href="/" className="change">Pick a destination</Link>
      </p>
    );

  return (
    <>
      <p className="results-sub" style={{ margin: "calc(var(--space-2) * -1) 0 var(--space-2)" }}>{state.nearby.length} places within {RADIUS_KM} km</p>
      <ul className="feed">
        {state.nearby.map(({ place, km }) => (
          <PlaceCard
            key={place.id}
            place={place}
            destinationName={destinationNames[place.destinationSlug] ?? place.destinationSlug}
            detail={`${placeCategoryName(place)} · ${formatDistance(km)} away`}
          />
        ))}
      </ul>
    </>
  );
}
