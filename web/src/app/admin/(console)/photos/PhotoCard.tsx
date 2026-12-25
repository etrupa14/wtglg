import Link from "next/link";
import { Star } from "lucide-react";
import type { StaffPhotoRow } from "@/lib/photos/admin";
import "@/styles/photos.css";
import { PhotoControls, PhotoDetailsForm } from "./PhotoControls";

const dateTime = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
const STATUS_LABEL = { pending: "Pending", approved: "Approved", rejected: "Rejected" } as const;

/** One photo with its facts and controls. `review` = the large pending-queue layout (no cover / re-process, link to the place). */
export function PhotoCard({ photo, review = false }: { photo: StaffPhotoRow; review?: boolean }) {
  return (
    <article className="ph-card">
      <div className="ph-card-media">
        {photo.previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived presigned URL, not optimisable by next/image
          <img src={photo.previewUrl} alt={photo.caption || `Photo of ${photo.placeName}`} loading="lazy" />
        ) : (
          <span>No preview available</span>
        )}
      </div>
      <div className="ph-card-meta">
        <span className={`badge badge-${photo.status}`}>{STATUS_LABEL[photo.status]}</span>
        {photo.isCover && <span className="badge badge-gem"><Star aria-hidden /> Cover</span>}
        <span className={`badge ${photo.processed ? "badge-approved" : "badge-pending"}`}>{photo.processed ? "Processed" : "Not processed"}</span>
      </div>
      <dl className="ph-card-facts">
        {review && (
          <>
            <dt>Place</dt>
            <dd><Link className="admin-link" href={`/admin/places/${photo.placeId}/photos`}>{photo.placeName}</Link> <span className="admin-muted">· {photo.destinationSlug}</span></dd>
          </>
        )}
        <dt>From</dt>
        <dd>{photo.submitter.kind === "staff" ? `Staff: ${photo.submitter.label}` : photo.submitter.label}</dd>
        <dt>Sent</dt>
        <dd><time dateTime={photo.createdAt.toISOString()}>{dateTime.format(photo.createdAt)}</time></dd>
        <dt>Rights</dt>
        <dd>Confirmed <time dateTime={photo.rightsConfirmedAt.toISOString()}>{dateTime.format(photo.rightsConfirmedAt)}</time></dd>
        {review && photo.caption && (
          <>
            <dt>Caption</dt>
            <dd>{photo.caption}</dd>
          </>
        )}
        {review && photo.credit && (
          <>
            <dt>Credit</dt>
            <dd>{photo.credit}</dd>
          </>
        )}
      </dl>
      {!review && <PhotoDetailsForm photo={photo} />}
      <PhotoControls photo={photo} compact={review} />
    </article>
  );
}
