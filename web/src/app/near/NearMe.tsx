"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PlaceCard } from "@/components/PlaceCard";
import { PoseGr, PoseWtg } from "@/components/brand/Poses";
import { placeCategoryName } from "@/lib/categories";
import { distanceKm, travelEstimate } from "@/lib/maps";
import { getIntent, getTopic, matchesTopic } from "@/lib/topics";
import type { Place } from "@/lib/types";
import { topicSubject } from "@/lib/where";

type State = { kind: "asking" } | { kind: "denied" } | { kind: "ready"; nearby: { place: Place; km: number }[] };

const RADIUS_KM = 60;

/**
 * Places sorted by distance from the visitor, optionally for one intent (Coffee, Gig, ...). The location is
 * read in the browser and never sent to us: the approved places come down with the page and the browser orders them.
 * Chains never show.
 */
export function NearMe({ places, destinationNames, intent }: { places: Place[]; destinationNames: Record<string, string>; intent: string | null }) {
  const [state, setState] = useState<State>({ kind: "asking" });
  const topic = getTopic(getIntent(intent)?.topic ?? "where-to-go")!;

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
          .filter((place) => matchesTopic(topic, topicSubject(place)))
          .map((place) => ({ place, km: distanceKm(here, place.location) }))
          .filter((p) => p.km <= RADIUS_KM)
          .sort((a, b) => a.km - b.km)
          .slice(0, 30);
        setState({ kind: "ready", nearby });
      },
      () => setState({ kind: "denied" }),
      { maximumAge: 300_000, timeout: 10_000 },
    );
  }, [places, topic]);

  if (state.kind === "asking")
    return (
      <div className="brand-moment is-loading">
        <PoseGr height={96} className="brand-pose-bob" />
        <p className="results-sub" role="status">Finding places around you…</p>
      </div>
    );
  if (state.kind === "denied")
    return (
      <p className="results-sub">
        We couldn’t get your location. Allow location access, or <Link href="/" className="change">pick a destination</Link>.
      </p>
    );
  if (!state.nearby.length)
    return (
      <div className="brand-moment">
        <PoseWtg height={96} />
        <p className="results-sub">
          Nothing within {RADIUS_KM} km yet. Where ya headed? <Link href="/" className="change">Pick a destination</Link>
        </p>
      </div>
    );

  return (
    <>
      <p className="results-sub" style={{ margin: "0 0 var(--space-2)" }}>{state.nearby.length} {state.nearby.length === 1 ? "spot" : "spots"} within {RADIUS_KM} km, nearest first (as the crow flies)</p>
      <ul className="feed">
        {state.nearby.map(({ place, km }) => (
          <PlaceCard
            key={place.id}
            place={place}
            destinationName={destinationNames[place.destinationSlug] ?? place.destinationSlug}
            detail={`${placeCategoryName(place)} · ${travelEstimate(km).distance} · ${travelEstimate(km).time}`}
          />
        ))}
      </ul>
    </>
  );
}
