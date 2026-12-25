import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Check, ExternalLink, Images } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { formatDateTime, IDENTIFIER_LABEL } from "../format";
import { MergePanel } from "../MergePanel";
import { PlaceForm } from "../PlaceForm";
import { getPlaceDetail, allCategories, type PlaceDetail } from "../queries";
import { StatusActions } from "../StatusActions";
import { StatusBadge } from "../StatusBadge";
import "@/styles/admin-places.css";

export const metadata: Metadata = { title: "Place" };

const SAVED: Record<string, string> = {
  created: "Saved as pending. It will go live once approved.",
  approved: "Approved. It is live on the public site.",
  approve: "Approved. It is live on the public site.",
  reject: "Rejected.",
  hide: "Hidden from the public site.",
  unhide: "Visible on the public site again.",
  reopen: "Moved back to pending.",
  saved: "Changes saved.",
  merged: "Merged. This is the place that was kept.",
};

export default async function PlacePage({ params, searchParams }: PageProps<"/admin/places/[id]">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const staff = await requireStaff();
  const detail = await getPlaceDetail(id);
  // Unknown id and "not yours" look the same.
  if (!detail || !can(staff, "place.edit", { destinationId: detail.place.destinationId })) notFound();

  const { place } = detail;
  const { saved } = await searchParams;
  const banner = typeof saved === "string" ? SAVED[saved] : undefined;
  const canApprove = can(staff, "place.approve", { destinationId: place.destinationId });
  const categories = await allCategories();
  const merged = place.status === "merged";

  return (
    <>
      <div className="admin-head">
        <div className="place-title">
          <h1 className="admin-h1">{place.name}</h1>
          <StatusBadge status={place.status} />
        </div>
        <Link href="/admin/places" className="admin-link">Back to places</Link>
      </div>
      <p className="help">
        {detail.destinationName} · {detail.categoryName}
        {place.publishedAt ? ` · first published ${formatDateTime(place.publishedAt)}` : ""}
      </p>

      {banner && (
        <p className="admin-ok" role="status">
          <Check aria-hidden /> {banner}
        </p>
      )}

      <div className="admin-actions">
        <Link href={`/admin/places/${place.id}/photos`} className="btn btn-secondary btn-sm"><Images aria-hidden /> Photos ({detail.counts.photos})</Link>
        {place.status === "approved" && (
          <Link href={`/${detail.destinationSlug}/${place.slug}`} className="btn btn-ghost btn-sm" target="_blank" rel="noopener">
            <ExternalLink aria-hidden /> View on site
          </Link>
        )}
      </div>

      {merged ? (
        <section className="admin-card" aria-labelledby="merged-h">
          <h2 className="admin-h2" id="merged-h">Merged</h2>
          <p className="help">
            This place was merged and can&apos;t be edited.{" "}
            {detail.mergedInto ? (
              <>Edit <Link className="admin-link" href={`/admin/places/${detail.mergedInto.id}`}>{detail.mergedInto.name}</Link> instead.</>
            ) : null}
          </p>
        </section>
      ) : (
        <section className="admin-card" aria-labelledby="status-h">
          <h2 className="admin-h2" id="status-h">Status</h2>
          {canApprove ? (
            <StatusActions placeId={place.id} status={place.status} />
          ) : (
            <p className="help">You can edit this place but not change its status.</p>
          )}
        </section>
      )}

      {!merged && (
        <section className="admin-card" aria-labelledby="edit-h">
          <h2 className="admin-h2" id="edit-h">Details</h2>
          <PlaceForm
            destinations={[]}
            categories={categories}
            approvableDestinationIds={[]}
            initial={{
              id: place.id,
              name: place.name,
              destinationName: detail.destinationName,
              categoryId: place.categoryId,
              area: place.area,
              address: place.address,
              lat: place.location.y,
              lng: place.location.x,
              description: place.description,
              tip: place.tip ?? "",
              hours: place.hours ?? "",
              phone: place.phone ?? "",
              website: place.website ?? "",
              isHiddenGem: place.isHiddenGem,
              isCommunityPick: place.isCommunityPick,
            }}
          />
        </section>
      )}

      <section className="admin-card" aria-labelledby="ids-h">
        <h2 className="admin-h2" id="ids-h">Identifiers</h2>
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
      </section>

      {canApprove && (place.status === "pending" || place.status === "approved" || place.status === "hidden") && (
        <section className="admin-card" aria-labelledby="merge-h">
          <h2 className="admin-h2" id="merge-h">Merge into another place</h2>
          <MergePanel placeId={place.id} placeName={place.name} placeStatus={place.status} counts={detail.counts} />
        </section>
      )}

      <section className="admin-card" aria-labelledby="history-h">
        <h2 className="admin-h2" id="history-h">History</h2>
        <History rows={detail.history} />
      </section>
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
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function detailOf(row: PlaceDetail["history"][number]): string {
  const after = isRecord(row.after) ? row.after : {};
  if (row.action === "place.update") return `Changed: ${Object.keys(after).join(", ") || "nothing"}`;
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
