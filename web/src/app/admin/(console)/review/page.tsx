import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Store } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { canAnywhere } from "@/lib/permissions";
import { listReview, reviewCount } from "@/lib/review";
import { notFound } from "next/navigation";
import { age } from "../queue/_lib/format";
import { editableDestinations } from "../places/queries";
import "@/styles/admin-places.css";

export const metadata: Metadata = { title: "Review" };

const UUID = /^[0-9a-f-]{36}$/i;
const CHIP: Record<string, string> = { new_place: "badge-gem", edit: "badge-gem", report: "badge-pending", takedown: "badge-disabled", import: "badge-community", photo: "badge-gem", draft: "badge-hidden", business: "badge-approved" };

const DONE: Record<string, string> = { handled: "Done. The request is recorded.", approved: "Approved and published.", rejected: "Rejected.", merged: "Merged into the existing place." };

export default async function ReviewPage({ searchParams }: PageProps<"/admin/review">) {
  const staff = await requireStaff();
  if (!canAnywhere(staff, "submission.review") && !canAnywhere(staff, "photo.approve") && !canAnywhere(staff, "place.edit")) notFound();
  const sp = await searchParams;
  const raw = typeof sp.destination === "string" ? sp.destination : undefined;
  const destinationId = raw && UUID.test(raw) ? raw : undefined;
  const done = typeof sp.done === "string" ? DONE[sp.done] : undefined;

  const [items, total, destinations] = await Promise.all([listReview(staff, { destinationId }), reviewCount(staff), editableDestinations(staff)]);

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">Review</h1>
        {done && <p className="sq-banner" role="status">{done}</p>}
        {destinations.length > 1 && (
          <form method="get" className="admin-inline-form">
            <label className="help" htmlFor="rv-destination">Destination</label>
            <select id="rv-destination" name="destination" className="input admin-input-sm" defaultValue={destinationId ?? ""}>
              <option value="">All</option>
              {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <button type="submit" className="btn btn-secondary btn-sm">Show</button>
          </form>
        )}
      </div>
      <p className="help">
        {total === 0 ? "Nothing is waiting." : `${total} waiting, oldest first.`} Suggestions, edits, reports, imports, photos, staff drafts and business replies all land here.
      </p>

      {items.length === 0 ? (
        <div className="as-empty" role="status">
          <p className="admin-h2">{destinationId ? "Nothing waiting for this destination." : "Nothing waiting. Nice."}</p>
          {destinationId && <Link href="/admin/review" className="admin-link">Show all destinations</Link>}
        </div>
      ) : (
        <ul className="as-list">
          {items.map((item) => (
            <li key={item.key}>
              <Link href={item.href} className="as-row">
                <span className={`badge as-chip ${CHIP[item.type]}`}>{item.label}</span>
                <div>
                  <p className="as-row-name">{item.placeName}</p>
                  <p className="as-row-meta">{item.destinationName ?? "Unknown destination"}{item.detail ? ` · ${item.detail}` : ""}</p>
                  {item.type === "business" && item.ownerVerified !== undefined && (
                    <p className={item.ownerVerified ? "as-row-owner as-row-owner-on" : "as-row-owner"}>
                      <Store aria-hidden /> {item.ownerVerified ? "Owner verified" : "Not owner verified"}
                    </p>
                  )}
                </div>
                <span className="as-row-age">{age(item.createdAt)} <ChevronRight aria-hidden style={{ width: 16, height: 16, verticalAlign: "middle" }} /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {total > items.length && <p className="help">Showing the oldest {items.length} of {total}; the rest appear as you clear these.</p>}
    </>
  );
}
