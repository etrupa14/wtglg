import Link from "next/link";
import { ArrowLeft, Clock, Gem, Lightbulb, MapPin, Users } from "lucide-react";
import { AddPhoto } from "../[place]/AddPhoto";
import { JsonLd } from "@/components/JsonLd";
import { OwnerVerifiedBadge, PlaceTags, PriceMark, VerifiedBadge } from "@/components/PlaceTags";
import { PhotoStrip } from "@/components/PhotoStrip";
import { PhotoView } from "@/components/PhotoView";
import { PlaceActions } from "@/components/PlaceActions";
import { SuggestEditLink } from "@/components/SuggestEditLink";
import { toPlanItem } from "@/components/plan-item";
import type { DestinationSummary } from "@/lib/data";
import { breadcrumbJsonLd, placeJsonLd } from "@/lib/seo/structured-data";
import { absoluteUrl } from "@/lib/site";
import type { Photo, Place } from "@/lib/types";
import { kindTopic, tagTopics } from "@/lib/topics";
import { placeKind, placeWhere, topicSubject } from "@/lib/where";
import { WhatsNext } from "./WhatsNext";

/** Shown when a place has no approved photo yet: one tinted tile with the category icon. */
const NO_PHOTO: Photo = { id: "no-photo", tone: "neutral", ratio: 0.75, caption: "", credit: "", status: "approved" };

export function PlaceView({ place, destination }: { place: Place; destination: DestinationSummary }) {
  const url = absoluteUrl(`/${destination.slug}/${place.slug}`);
  const subject = topicSubject(place);
  const kind = kindTopic(subject);
  const tagLinks = Object.fromEntries(Object.entries(tagTopics(subject)).map(([tag, topic]) => [tag, `/${destination.slug}/${topic}`]));
  const crumbs = [
    { name: destination.name, url: absoluteUrl(`/${destination.slug}`) },
    ...(place.neighbourhood ? [{ name: place.neighbourhood.name, url: absoluteUrl(`/${destination.slug}/${place.neighbourhood.slug}`) }] : []),
    { name: place.name, url },
  ];

  return (
    <>
      <JsonLd data={[placeJsonLd(place, destination, url), breadcrumbJsonLd(crumbs)]} />
      <article className="place">
        <Link href={`/${destination.slug}`} className="back-link"><ArrowLeft aria-hidden />{destination.name}</Link>

        <PhotoStrip label={`Photos of ${place.name}`}>
          {(place.photos.length ? place.photos : [NO_PHOTO]).map((photo, i) => (
            <figure key={photo.id}>
              <div className="strip-photo">
                <PhotoView photo={photo} category={place.category} alt={photo.caption ? `${place.name}: ${photo.caption}` : place.name} eager={i === 0} />
              </div>
              {photo.credit && (
                <figcaption>
                  Photo:{" "}
                  {photo.sourceUrl ? (
                    <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer" className="photo-credit-link">
                      {photo.credit} <span aria-hidden>↗</span>
                    </a>
                  ) : (
                    photo.credit
                  )}
                </figcaption>
              )}
            </figure>
          ))}
        </PhotoStrip>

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
            {kind ? <Link href={`/${destination.slug}/${kind.slug}`} className="place-line-link">{kind.kind}</Link> : placeKind(place)}
            <PriceMark labels={place.labels} />
            {" · "}
            {place.neighbourhood ? (
              <>
                <Link href={`/${destination.slug}/${place.neighbourhood.slug}`} className="place-line-link">{place.neighbourhood.name}</Link>, {destination.name}
              </>
            ) : (
              placeWhere(place, destination.name)
            )}
          </p>
          {place.verifiedAt && <VerifiedBadge at={place.verifiedAt} />}
          {place.ownerVerifiedAt && <OwnerVerifiedBadge at={place.ownerVerifiedAt} />}
          {place.tags.includes("gem") && <p className="row-tag"><Gem aria-hidden />Hidden gem</p>}
          {place.tags.includes("community") && <p className="row-tag" style={{ color: "var(--blue)" }}><Users aria-hidden />Community pick</p>}
          <PlaceTags labels={place.labels} links={tagLinks} />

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

          <WhatsNext place={place} />
        </div>
      </article>

      <PlaceActions item={toPlanItem(place)} destinationName={destination.name} />
    </>
  );
}
