import Link from "next/link";
import { BadgeCheck, Gem, Store, Users } from "lucide-react";
import { placeCategoryName } from "@/lib/categories";
import type { Place } from "@/lib/types";
import { placeArea } from "@/lib/where";
import { AddButton } from "./AddButton";
import { PhotoView } from "./PhotoView";
import { OWNER_VERIFIED_HINT } from "./PlaceTags";
import { toPlanItem } from "./plan-item";

/** A big photo with the name under it. The picture is the pitch; everything else stays quiet. */
export function PlaceCard({ place, destinationName, detail }: { place: Place; destinationName: string; detail?: string }) {
  const href = `/${place.destinationSlug}/${place.slug}`;
  const cover = place.photos[0];
  // One badge on the photo: the first highlight (author verified, then hidden gem, then community pick).
  const tag = place.tags.includes("verified") ? "verified" : place.tags.includes("gem") ? "gem" : place.tags.includes("community") ? "community" : null;
  return (
    <li className="pcard">
      <div className="pcard-media">
        <Link href={href} tabIndex={-1} aria-hidden className="pcard-photo">
          {cover ? <PhotoView photo={cover} category={place.category} alt="" /> : <span className="ph" />}
        </Link>
        {tag === "verified" && <span className="pcard-tag pcard-verified"><BadgeCheck aria-hidden />Author verified</span>}
        {tag === "gem" && <span className="pcard-tag"><Gem aria-hidden />Hidden gem</span>}
        {tag === "community" && <span className="pcard-tag"><Users aria-hidden />Community pick</span>}
        <AddButton item={toPlanItem(place)} destinationName={destinationName} onPhoto />
      </div>
      <Link href={href} className="pcard-text">
        <span className="pcard-name">{place.name}</span>
        {place.ownerVerifiedAt && (
          <span className="pcard-owner" title={OWNER_VERIFIED_HINT}>
            <Store aria-hidden />
            Owner verified
          </span>
        )}
        <span className="pcard-meta">{detail ?? [placeCategoryName(place), placeArea(place)].filter(Boolean).join(" · ")}</span>
      </Link>
    </li>
  );
}
