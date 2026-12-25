import type { Metadata } from "next";
import Link from "next/link";
import { asc, inArray } from "drizzle-orm";
import { Camera, ChevronRight, Copy, MapPinned } from "lucide-react";
import { db } from "@/db";
import { destinations } from "@/db/schema";
import { requireCanAnywhere } from "@/lib/auth/session";
import { QUEUE_KINDS, listQueue, queueCounts, type QueueKind } from "@/lib/submissions";
import { KIND_LABEL, KIND_SINGULAR, ORIGINS, ORIGIN_LABEL, age, sourceBadge, summaryOf, titleOf } from "./_lib/format";

export const metadata: Metadata = { title: "Queue" };

const STATUSES = ["pending", "approved", "rejected", "merged"] as const;
const DONE: Record<string, string> = { approved: "Approved and published.", rejected: "Rejected.", merged: "Merged into the existing place." };

export default async function QueuePage({ searchParams }: PageProps<"/admin/queue">) {
  const staff = await requireCanAnywhere("submission.review");
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

  const kind: QueueKind = QUEUE_KINDS.find((k) => k === one(sp.kind)) ?? "new_place";
  const status = STATUSES.find((s) => s === one(sp.status)) ?? "pending";
  const origin = ORIGINS.find((o) => o === one(sp.origin));
  const destinationId = one(sp.destination) && /^[0-9a-f-]{36}$/i.test(one(sp.destination)!) ? one(sp.destination) : undefined;
  const done = DONE[one(sp.done) ?? ""];

  const [counts, { items, total }, destinationOptions] = await Promise.all([
    queueCounts(staff),
    listQueue(staff, { kind, status, destinationId, origin, limit: 50 }),
    db
      .select({ id: destinations.id, name: destinations.name })
      .from(destinations)
      .where(staff.role === "admin" || staff.scopedDestinationIds.length === 0 ? undefined : inArray(destinations.id, [...staff.scopedDestinationIds]))
      .orderBy(asc(destinations.name)),
  ]);

  const href = (over: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const next = { kind, status: status === "pending" ? undefined : status, destination: destinationId, origin, ...over };
    for (const [k, v] of Object.entries(next)) if (v) params.set(k, v);
    return `/admin/queue?${params}`;
  };

  return (
    <>
      <h1 className="admin-h1">Queue</h1>
      {done && <p className="sq-banner" role="status">{done}</p>}

      <nav className="sq-tabs" aria-label="Submission type">
        {QUEUE_KINDS.map((k) => (
          <Link key={k} href={href({ kind: k })} className="sq-tab" aria-current={k === kind ? "page" : undefined}>
            {KIND_LABEL[k]} <span className="sq-count">{counts[k]}</span>
          </Link>
        ))}
      </nav>

      <div className="sq-links">
        <Link href="/admin/photos" className="sq-link-card">
          <span><Camera aria-hidden /> Photos waiting for review</span>
          <span className="sq-count">{counts.photos}</span>
        </Link>
        <Link href="/admin/places?status=pending" className="sq-link-card">
          <span><MapPinned aria-hidden /> Places added by staff, not yet published</span>
          <span className="sq-count">{counts.pendingPlaces}</span>
        </Link>
      </div>

      <div className="sq-filters">
        <form method="get" className="admin-inline-form">
          <input type="hidden" name="kind" value={kind} />
          {status !== "pending" && <input type="hidden" name="status" value={status} />}
          <label className="help" htmlFor="q-origin">From</label>
          <select id="q-origin" name="origin" className="input admin-input-sm" defaultValue={origin ?? ""}>
            <option value="">Everyone</option>
            {ORIGINS.map((o) => <option key={o} value={o}>{ORIGIN_LABEL[o]}</option>)}
          </select>
          {destinationOptions.length > 1 && (
            <>
              <label className="help" htmlFor="q-destination">Destination</label>
              <select id="q-destination" name="destination" className="input admin-input-sm" defaultValue={destinationId ?? ""}>
                <option value="">All</option>
                {destinationOptions.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </>
          )}
          <button type="submit" className="btn btn-secondary btn-sm">Filter</button>
        </form>
        <Link href={href({ status: status === "pending" ? "approved" : undefined })} className="admin-link">
          {status === "pending" ? "Show decided" : "Show pending"}
        </Link>
        {status !== "pending" && (
          <span className="admin-inline-form">
            {STATUSES.filter((s) => s !== "pending").map((s) => (
              <Link key={s} href={href({ status: s })} aria-current={s === status ? "true" : undefined} className={s === status ? "admin-link sq-status-on" : "admin-link"}>{s}</Link>
            ))}
          </span>
        )}
      </div>

      {items.length === 0 ? (
        <p className="help">{status === "pending" ? "Nothing waiting. Nice." : "Nothing here."}</p>
      ) : (
        <ul className="sq-list">
          {items.map((item) => {
            const top = item.matchCandidates[0];
            return (
              <li key={item.id}>
                <Link href={`/admin/queue/${item.id}`} className="sq-item">
                  <div className="sq-item-top">
                    <h2 className="sq-item-title">{titleOf(item)}</h2>
                    <span className="badge badge-gem">{KIND_SINGULAR[item.kind as QueueKind]}</span>
                    {sourceBadge(item) && <span className="badge badge-community">{sourceBadge(item)}</span>}
                    {status !== "pending" && <span className={`badge badge-${item.status === "rejected" ? "rejected" : "approved"}`}>{item.status}</span>}
                    {item.kind === "new_place" && top && (
                      <span className="sq-flag"><Copy aria-hidden /> {item.matchCandidates.length} possible duplicate{item.matchCandidates.length > 1 ? "s" : ""}</span>
                    )}
                    <ChevronRight aria-hidden style={{ marginLeft: "auto", width: 18, height: 18 }} />
                  </div>
                  <p className="sq-item-meta">{summaryOf(item)}</p>
                  <p className="sq-item-meta">
                    {item.destinationName ?? "Unknown destination"} · {item.origin === "import" ? "staff import" : item.origin} · {age(item.createdAt)}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {total > items.length && <p className="help">Showing the first {items.length} of {total}.</p>}
    </>
  );
}
