import { TagIcon } from "@/components/TagIcon";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Clock, ExternalLink, Gem, Globe, Lightbulb, LinkIcon, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import { PhotoStrip } from "@/components/PhotoStrip";
import { PhotoView } from "@/components/PhotoView";
import { getPreview } from "@/lib/invites";
import { LEGAL } from "@/lib/legal";
import type { CategorySlug, Photo } from "@/lib/types";
import { Confirmation } from "./Confirmation";
import { PreviewDecision } from "./PreviewDecision";
import "@/styles/invites.css";

// A private link for one business: never indexed, never sent on as a referrer.
export const metadata: Metadata = { title: "Your listing preview", robots: { index: false, follow: false }, referrer: "no-referrer" };

const NO_PHOTO: Photo = { id: "no-photo", tone: "neutral", ratio: 0.75, caption: "", credit: "", status: "approved" };

export default function PreviewPage({ params }: PageProps<"/preview/[token]">) {
  return (
    <div className="bi-page">
      <Suspense fallback={<p className="bi-loading" role="status">Loading your preview…</p>}>
        <PreviewContent params={params} />
      </Suspense>
    </div>
  );
}

const date = (d: Date) => d.toLocaleDateString("en-PH", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Manila" });

function Closed({ title, body }: { title: string; body: React.ReactNode }) {
  return (
    <section className="bi-closed" aria-labelledby="bi-closed-h">
      <span className="bi-closed-icon" aria-hidden><ShieldCheck /></span>
      <h1 id="bi-closed-h" className="bi-h1">{title}</h1>
      <p className="bi-lead">{body}</p>
      <a className="btn btn-secondary" href={`mailto:${LEGAL.contactEmail}`}><Mail aria-hidden /> Contact us</a>
      <p className="bi-fine">{LEGAL.contactEmail}</p>
    </section>
  );
}


async function PreviewContent({ params }: { params: PageProps<"/preview/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  const preview = await getPreview(token);

  if (preview.state === "not_found") {
    return <Closed title="This link isn't working" body="It may be mistyped or incomplete. Ask the person who sent it for a new one, or write to us." />;
  }
  if (preview.state === "expired" || preview.state === "revoked") {
    return preview.state === "expired" ? (
      <Closed title="This link has expired" body={<>The preview for <strong>{preview.placeName}</strong> is no longer open. Nothing was published from it. Write to us if you&apos;d like a new one.</>} />
    ) : (
      <Closed title="This link was withdrawn" body={<>We replaced or cancelled this preview for <strong>{preview.placeName}</strong>. If someone sent you a newer link, use that one.</>} />
    );
  }
  if (preview.state === "answered") {
    return (
      <Confirmation
        kind={preview.kind}
        decision={preview.decision}
        published={preview.published}
        photosPublished={preview.photosPublished}
        placeName={preview.placeName}
        respondedOn={preview.respondedAt ? date(preview.respondedAt) : undefined}
      />
    );
  }

  const { place, photos } = preview;
  const strip: Photo[] = photos.length ? photos.map((p, i) => ({ id: p.id, src: p.src ?? undefined, tone: (["blue", "violet", "neutral"] as const)[i % 3], ratio: p.ratio, caption: p.caption, credit: "", status: "approved" })) : [NO_PHOTO];
  const category = place.categorySlug as CategorySlug;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${place.location.lat},${place.location.lng}`;
  const live = preview.kind === "published";

  return (
    <>
      {live ? (
        <div className="bi-banner" role="note">
          <span className="bi-banner-pill">Live</span>
          <span>
            Your place is on wtggrlg. Here&apos;s how it looks.
            {preview.liveUrl && <> <a href={preview.liveUrl} target="_blank" rel="noopener noreferrer">See the live page <ExternalLink aria-hidden style={{ width: 14, height: 14, verticalAlign: "-2px" }} /></a></>}
          </span>
        </div>
      ) : (
        <div className="bi-banner" role="note">
          <span className="bi-banner-pill">Preview</span>
          <span>Not public yet. Only people with this link can see it.</span>
        </div>
      )}

      <header className="bi-intro">
        <p className="bi-eyebrow">wtggrlg · a few of us keeping a list of good spots around {place.area || place.destinationName}</p>
        {live ? (
          <>
            <h1 className="bi-h1">We added {place.name} to our list</h1>
            <p className="bi-lead">
              We really like your place, so it&apos;s up. Fix anything that&apos;s off, pick which photos we can use, or ask us to take it down. Totally fine either way, no questions asked. We don&apos;t sell anything or take bookings: we just keep a list of places we like.
            </p>
          </>
        ) : (
          <>
            <h1 className="bi-h1">Can we point people to {place.name}?</h1>
            <p className="bi-lead">
              Here&apos;s how your page would look. We don&apos;t sell anything or take bookings: we just keep a list of places we like. You decide what we show, and you can ask us to take it down any time.
            </p>
          </>
        )}
      </header>

      <article className="place bi-place" aria-label="Your listing, as visitors would see it">
        <PhotoStrip label={`Photos of ${place.name}`}>
          {strip.map((photo, i) => (
            <figure key={photo.id}>
              <div className="strip-photo">
                <PhotoView photo={photo} category={category} alt={photo.caption ? `${place.name}: ${photo.caption}` : place.name} eager={i === 0} />
              </div>
            </figure>
          ))}
        </PhotoStrip>
        <div className="place-text">
          <h2 className="place-title">{place.name}</h2>
          <p className="place-line">{[place.categoryName, [place.area, place.destinationName].filter(Boolean).join(", ")].join(" · ")}</p>
          {place.isHiddenGem && <p className="row-tag"><Gem aria-hidden />Hidden gem</p>}
          {place.labels.length > 0 && (
            <ul className="place-labels" aria-label="Tags">
              {place.labels.map((l) => <li key={l.slug} className="place-label"><TagIcon icon={l.icon} />{l.label}</li>)}
            </ul>
          )}
          {place.description ? <p className="place-desc">{place.description}</p> : <p className="place-desc bi-missing">No description yet. You can suggest one below.</p>}
          <ul className="info-list">
            {place.address && <li><MapPin aria-hidden /><span>{place.address} · <a href={mapsUrl} target="_blank" rel="noopener noreferrer">Open in Maps</a></span></li>}
            {!place.address && <li><MapPin aria-hidden /><a href={mapsUrl} target="_blank" rel="noopener noreferrer">See the pin in Maps</a></li>}
            {place.hours && <li><Clock aria-hidden /><span>{place.hours}</span></li>}
            {place.phone && <li><Phone aria-hidden /><span>{place.phone}</span></li>}
            {place.website && <li><Globe aria-hidden /><span className="bi-break">{place.website}</span></li>}
            {place.tip && <li><Lightbulb aria-hidden /><span>{place.tip}</span></li>}
          </ul>
        </div>
      </article>

      <PreviewDecision
        token={token}
        kind={preview.kind}
        placeName={place.name}
        autoPublish={preview.autoPublish}
        expiresOn={date(preview.expiresAt)}
        photos={photos.map((p) => ({ id: p.id, src: p.src, caption: p.caption }))}
        uploads={preview.uploads.length}
        current={{ name: place.name, description: place.description, address: place.address, phone: place.phone ?? "", website: place.website ?? "", hours: place.hours ?? "", tip: place.tip ?? "" }}
      />

      <footer className="bi-foot">
        <p className="bi-fine">
          <LinkIcon aria-hidden /> We don&apos;t own your business, your name or your photos, and we never sell listings. Read our <Link href="/terms">terms</Link> and <Link href="/privacy">privacy policy</Link>, or write to <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>.
        </p>
      </footer>
    </>
  );
}
