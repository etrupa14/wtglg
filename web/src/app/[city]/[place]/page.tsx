import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ArrowLeft, Clock, Gem, Lightbulb, MapPin, Users } from "lucide-react";
import { AddPhoto } from "./AddPhoto";
import { PlaceTags, PriceMark, VerifiedBadge } from "@/components/PlaceTags";
import { PhotoView } from "@/components/PhotoView";
import { PlaceActions } from "@/components/PlaceActions";
import { SuggestEditLink } from "@/components/SuggestEditLink";
import { PlaceCard } from "@/components/PlaceCard";
import { toPlanItem } from "@/components/plan-item";
import { getDestination, getPlace, getPlaceRedirect, listPlaceParams, listPlaces, placeCategoryName } from "@/lib/data";
import type { Photo } from "@/lib/types";
import { distanceKm, formatDistance } from "@/lib/maps";

/** Shown when a place has no approved photo yet: one tinted tile with the category icon. */
const NO_PHOTO: Photo = { id: "no-photo", tone: "neutral", ratio: 0.75, caption: "", credit: "", status: "approved" };

export async function generateStaticParams() {
  return listPlaceParams();
}

export async function generateMetadata({ params }: PageProps<"/[city]/[place]">): Promise<Metadata> {
  const { city, place: slug } = await params;
  const place = await getPlace(city, slug);
  if (!place) return {};
  // The main photo (photos come cover first) is the share image; absolute URLs only, so a relative key never leaks into a tag.
  const image = place.photos[0]?.src;
  const images = image && /^https?:\/\//.test(image) ? [{ url: image, alt: place.name }] : undefined;
  return {
    title: place.name,
    description: place.description,
    ...(images ? { openGraph: { title: place.name, description: place.description, images }, twitter: { card: "summary_large_image" as const, images } } : {}),
  };
}

export default async function PlacePage({ params }: PageProps<"/[city]/[place]">) {
  const { city, place: slug } = await params;
  const [destination, place] = await Promise.all([getDestination(city), getPlace(city, slug)]);
  if (!destination || !place) {
    // A renamed or merged place keeps its old URL working.
    const moved = await getPlaceRedirect(city, slug);
    if (moved) permanentRedirect(`/${moved.destinationSlug}/${moved.slug}`);
    notFound();
  }

  const nearby = (await listPlaces(city))
    .filter((p) => p.id !== place.id)
    .map((p) => ({ p, km: distanceKm(place.location, p.location) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 4);

  return (
    <>
      <article className="place">
        <Link href={`/${city}`} className="back-link"><ArrowLeft aria-hidden />{destination.name}</Link>

        <div className="strip" aria-label={`Photos of ${place.name}`}>
          {(place.photos.length ? place.photos : [NO_PHOTO]).map((photo, i) => (
            <figure key={photo.id}>
              <div className="strip-photo">
                <PhotoView photo={photo} category={place.category} alt={photo.caption ? `${place.name}: ${photo.caption}` : place.name} eager={i === 0} />
              </div>
              {photo.credit && (
                <figcaption>
                  Photo: {photo.sourceUrl ? <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer">{photo.credit}</a> : photo.credit}
                </figcaption>
              )}
            </figure>
          ))}
        </div>

        {place.photos.length > 0 && (
          <p className="photo-rights">
            Photos are shared by visitors, staff and owners. We don&apos;t own them: they belong to their photographers. Is one of them yours?{" "}
            <Link href={`/suggest/edit?${new URLSearchParams({ place: `${destination.slug}/${place.slug}`, reason: "photo_removal" })}#report`}>Request removal</Link>
          </p>
        )}

        <AddPhoto placeId={place.id} placeName={place.name} />

        <div className="place-text">
          <h1 className="place-title">{place.name}</h1>
          <p className="place-line">
            {placeCategoryName(place)}
            <PriceMark labels={place.labels} />
            {" · "}
            {[place.area, destination.name].filter(Boolean).join(", ")}
          </p>
          {place.verifiedAt && <VerifiedBadge at={place.verifiedAt} />}
          {place.tags.includes("gem") && <p className="row-tag"><Gem aria-hidden />Hidden gem</p>}
          {place.tags.includes("community") && <p className="row-tag" style={{ color: "var(--blue)" }}><Users aria-hidden />Community pick</p>}
          <PlaceTags labels={place.labels} />

          <p className="place-desc">{place.description}</p>

          <ul className="info-list">
            {place.address && <li><MapPin aria-hidden /><span>{place.address}</span></li>}
            {place.hours && <li><Clock aria-hidden /><span>{place.hours}</span></li>}
            {place.tip && <li><Lightbulb aria-hidden /><span>{place.tip}</span></li>}
          </ul>

          <p className="place-suggest">
            <SuggestEditLink destinationSlug={destination.slug} slug={place.slug} />
          </p>
          <p className="place-disclaimer">
            wtggrlg isn&apos;t affiliated with {place.name}. Details come from public information and visitors; check with the place before you go.{" "}
            <Link href={`/suggest/edit?${new URLSearchParams({ place: `${destination.slug}/${place.slug}`, reason: "owner_unlist" })}#report`}>Own this place?</Link>
          </p>

          {nearby.length > 0 && (
            <>
              <h2 className="section-label">Nearby</h2>
              <ul className="feed">
                {nearby.map(({ p, km }) => (
                  <PlaceCard key={p.id} place={p} destinationName={destination.name} detail={`${placeCategoryName(p)} · ${formatDistance(km)} away`} />
                ))}
              </ul>
            </>
          )}
        </div>
      </article>

      <PlaceActions item={toPlanItem(place)} destinationName={destination.name} />
    </>
  );
}
