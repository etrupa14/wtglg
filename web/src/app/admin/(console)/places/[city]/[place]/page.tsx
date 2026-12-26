import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Check, ExternalLink, ImagePlus, Images } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { facebookFetchEnabled } from "@/lib/feature-flags";
import { can, canEditPlace, canViewPlace } from "@/lib/permissions";
import { getMainPhoto } from "@/lib/photos/admin";
import { adminPlacePath, isUuid, placeIdFromAdminPath } from "@/lib/places/admin-path";
import { seoScoreFor } from "@/lib/seo/admin";
import { ScoreChip } from "../../../../_components/ScoreChip";
import { formatDateTime, IDENTIFIER_LABEL } from "../../format";
import { MergePanel } from "../../MergePanel";
import { PlaceEditor } from "../../PlaceEditor";
import { getPlaceDetail, allCategories, allTagGroups, neighbourhoodPickerData, type PlaceDetail } from "../../queries";
import { StatusActions } from "../../StatusActions";
import { StatusBadge } from "../../StatusBadge";
import { BusinessInvitePanel } from "./BusinessInvitePanel";
import "@/styles/admin-places.css";
import "@/styles/place-form.css";
import "@/styles/photo-batch.css";

export const metadata: Metadata = { title: "Place" };

const SAVED: Record<string, string> = {
  created: "Saved as a draft. It goes live once published.",
  approved: "Published. It is live on the public site.",
  approve: "Approved. It is live on the public site.",
  reject: "Rejected.",
  hide: "Hidden from the public site.",
  unhide: "Visible on the public site again.",
  reopen: "Moved back to pending.",
  saved: "Changes saved.",
  merged: "Merged. This is the place that was kept.",
};

/** /admin/places/<city>/<place>. Old id links (/admin/places/<uuid>, /admin/places/<uuid>/photos) redirect here. */
export default async function PlacePage({ params, searchParams }: PageProps<"/admin/places/[city]/[place]">) {
  const { city, place: slug } = await params;
  const staff = await requireStaff();
  if (isUuid(city)) {
    // /admin/places/<uuid>/photos lands here as city=<uuid>, place="photos".
    if (slug !== "photos") notFound();
    const sp = new URLSearchParams(Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    const to = await adminPlacePath(city, "/photos");
    permanentRedirect(to === "/admin/places" ? to : `${to}${sp.size ? `?${sp}` : ""}`);
  }
  const id = await placeIdFromAdminPath(city, slug);
  const detail = id ? await getPlaceDetail(id) : null;
  // Unknown id and "not yours" look the same.
  if (!detail || !canViewPlace(staff, detail.place)) notFound();

  const { place } = detail;
  const { saved } = await searchParams;
  const banner = typeof saved === "string" ? SAVED[saved] : undefined;
  const canEdit = canEditPlace(staff, place);
  const editor = can(staff, "place.edit", { destinationId: place.destinationId });
  const canApprove = can(staff, "place.approve", { destinationId: place.destinationId });
  const [categories, tags, mainPhoto, seo, hoods] = await Promise.all([
    allCategories(),
    allTagGroups(),
    getMainPhoto(place.id),
    seoScoreFor(place.id),
    neighbourhoodPickerData(staff, [place.destinationId]),
  ]);
  const facebookLink = detail.identifiers.find((i) => i.kind === "facebook_url")?.value ?? null;
  const merged = place.status === "merged";

  return (
    <>
      <div className="as-detail-head">
        <Link href="/admin/places" className="admin-link">Back to places</Link>
        <div className="place-title">
          <h1 className="admin-h1">{place.name}</h1>
          <StatusBadge status={place.status} />
          {editor && <Link href="/admin/seo" title={seo?.missing[0] ?? "SEO score"} className="score-link"><ScoreChip score={seo?.score} /></Link>}
        </div>
        <p className="help">{detail.destinationName} · {detail.categoryName}</p>
        <div className="as-detail-links">
          {place.status === "approved" && (
            <Link href={`/${detail.destinationSlug}/${place.slug}`} className="admin-link" target="_blank" rel="noopener">
              <ExternalLink aria-hidden /> View on site
            </Link>
          )}
          <Link href={`/admin/places/${city}/${slug}/photos`} className="admin-link"><Images aria-hidden /> Photos ({detail.counts.photos})</Link>
        </div>
      </div>

      <Link href={`/admin/places/${city}/${slug}/photos`} className="pm-hero">
        <span className="pm-hero-thumb">
          {mainPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element -- public CloudFront/S3 URL, not optimisable by next/image
            <img src={mainPhoto.src} alt={mainPhoto.caption || `Main photo of ${place.name}`} />
          ) : (
            <ImagePlus aria-hidden />
          )}
        </span>
        <span className="pm-hero-text">
          <strong>{mainPhoto ? "Main photo" : "No main photo yet"}</strong>
          <span className="help">{mainPhoto ? "Shown first on the place page and on cards." : canApprove ? "Upload photos and approve one to show it first." : "Add a few photos. We pick the main one at review."}</span>
        </span>
        <span className="pm-hero-cta">{canEdit ? "Manage photos" : "See photos"}</span>
      </Link>

      {banner && (
        <p className="admin-ok" role="status">
          <Check aria-hidden /> {banner}
        </p>
      )}

      <BusinessInvitePanel placeId={place.id} />

      {merged ? (
        <p className="help">
          This place was merged and can&apos;t be edited.{" "}
          {detail.mergedInto && editor ? (
            <>Edit <Link className="admin-link" href={`/admin/places/${detail.mergedInto.citySlug}/${detail.mergedInto.slug}`}>{detail.mergedInto.name}</Link> instead.</>
          ) : null}
        </p>
      ) : canApprove ? (
        <StatusActions placeId={place.id} status={place.status} />
      ) : (
        <p className="help">{canEdit ? "Waiting for review. You can keep editing it and adding photos until then." : "This one has been reviewed, so you can't change it here anymore. Spotted something? Tell an admin."}</p>
      )}

      {!merged && canEdit && (
        <PlaceEditor
          // Re-mount after a save so the form starts from what was saved (and shows no unsaved changes).
          key={place.updatedAt.toISOString()}
          mode="edit"
          placeId={place.id}
          categories={categories}
          tagGroups={tags}
          facebookFetch={facebookFetchEnabled()}
          {...hoods}
          facebookLink={facebookLink}
          initialTags={detail.tagSlugs}
          initial={{
            name: place.name,
            destinationId: place.destinationId,
            categoryId: place.categoryId,
            location: `${place.location.y}, ${place.location.x}`,
            area: place.area,
            neighbourhoodId: place.neighbourhoodId ?? "",
            address: place.address,
            description: place.description,
            tip: place.tip ?? "",
            hours: place.hours ?? "",
            phone: place.phone ?? "",
            website: place.website ?? "",
            isHiddenGem: place.isHiddenGem,
            isCommunityPick: place.isCommunityPick,
            authorVerified: place.verifiedAt !== null,
            ownerVerified: place.ownerVerifiedAt !== null,
          }}
          verified={place.verifiedAt ? { at: place.verifiedAt.toISOString(), by: detail.verifiedByName } : null}
          ownerVerified={
            place.ownerVerifiedAt
              ? { at: place.ownerVerifiedAt.toISOString(), by: detail.ownerVerifiedBy?.name ?? null, role: detail.ownerVerifiedBy?.role ?? null }
              : null
          }
          canVerify={canApprove}
        />
      )}

      <div className="as-folds">
        {canApprove && (place.status === "pending" || place.status === "approved" || place.status === "hidden") && (
          <details className="as-more as-fold">
            <summary>Merge into another place</summary>
            <MergePanel placeId={place.id} placeName={place.name} placeStatus={place.status} counts={detail.counts} />
          </details>
        )}

        <details className="as-more as-fold">
          <summary>Identifiers and links</summary>
          {detail.identifiers.length === 0 ? (
            <p className="help">None yet. Phone, website and social links help catch duplicates.</p>
          ) : (
            <dl className="place-ids">
              {detail.identifiers.map((i) => (
                <div key={`${i.kind}:${i.value}`}>
                  <dt>{IDENTIFIER_LABEL[i.kind] ?? i.kind}</dt>
                  <dd>{i.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="help">
            Link: <code>/{detail.destinationSlug}/{place.slug}</code>
            {detail.redirects.length > 0 && <> · old links that redirect here: {detail.redirects.map((r) => `/${detail.destinationSlug}/${r}`).join(", ")}</>}
          </p>
        </details>

        <details className="as-more as-fold">
          <summary>History{place.publishedAt ? ` (first published ${formatDateTime(place.publishedAt)})` : ""}</summary>
          <History rows={detail.history} />
        </details>
      </div>
    </>
  );
}

const ACTION_LABEL: Record<string, string> = {
  "place.create": "Created",
  "place.update": "Edited",
  "place.approve": "Approved",
  "place.reject": "Rejected",
  "place.hide": "Hidden",
  "place.unhide": "Unhidden",
  "place.reopen": "Re-opened",
  "place.merge": "Merged into another place",
  "place.owner_verify": "Owner verified (the business approved its preview)",
  "place.owner_unverify": "Owner verified removed",
};

const OWNER_UNVERIFY_REASON: Record<string, string> = {
  business_declined: "The business said no to a later link",
  owner_unlist_request: "The owner asked to be unlisted",
  staff: "Removed by staff",
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function detailOf(row: PlaceDetail["history"][number]): string {
  const after = isRecord(row.after) ? row.after : {};
  if (row.action === "place.update") return `Changed: ${Object.keys(after).join(", ") || "nothing"}`;
  if (row.action === "place.owner_unverify") return OWNER_UNVERIFY_REASON[String(after.reason)] ?? "";
  if (typeof after.reason === "string" && after.reason) return `Note: ${after.reason}`;
  if (row.action === "place.merge" && isRecord(after.moved)) {
    const m = after.moved;
    return `Moved ${String(m.photos)} photos, ${String(m.identifiers)} identifiers, ${String(m.planItems)} plan entries`;
  }
  return "";
}

function History({ rows }: { rows: PlaceDetail["history"] }) {
  if (rows.length === 0) return <p className="help">No history recorded.</p>;
  return (
    <ol className="place-history">
      {rows.map((r) => (
        <li key={r.id}>
          <div>
            <strong>{ACTION_LABEL[r.action] ?? r.action}</strong>
            <span className="admin-muted"> by {r.actorName ?? (r.actorType === "guest" ? "a visitor" : r.actorType)}</span>
          </div>
          {detailOf(r) && <div className="help">{detailOf(r)}</div>}
          <time className="help" dateTime={r.createdAt.toISOString()}>{formatDateTime(r.createdAt)}</time>
        </li>
      ))}
    </ol>
  );
}
