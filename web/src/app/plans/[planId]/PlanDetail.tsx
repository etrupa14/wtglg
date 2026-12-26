"use client";

import { use, useState } from "react";
import { startPageTransition } from "@/components/PageTransition";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronUp, Copy, GripVertical, MapPinned, Plus, Route, Share2, Trash2, X } from "lucide-react";
import {
  deletePlan,
  ensureShareUrl,
  moveItem,
  removeFromPlan,
  renamePlan,
  reorderItems,
  setNote,
  useHydrated,
  usePlans,
  useSyncStatus,
} from "@/lib/plans/store";
import { totalDistanceKm, routePartLabel } from "@/lib/plans/model";
import { MAX_NOTE } from "@/lib/plans/types";
import { distanceKm, formatDistance, routeUrls } from "@/lib/maps";
import { CategoryIcon } from "@/components/CategoryIcon";
import { categoryName } from "@/lib/categories";
import { SyncNote } from "../SyncNote";
import { PoseLg, PoseWtg } from "@/components/brand/Poses";
import "@/styles/plans.css";

type Share = { url: string; synced: boolean; copied: boolean };

export function PlanDetail({ params }: { params: Promise<{ planId: string }> }) {
  const { planId } = use(params);
  const router = useRouter();
  const hydrated = useHydrated();
  const { ready } = useSyncStatus();
  const plan = usePlans().find((p) => p.id === planId);
  const [share, setShare] = useState<Share | null>(null);
  const [sharing, setSharing] = useState(false);
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const [openNotes, setOpenNotes] = useState<Set<string>>(new Set());

  if (!hydrated) return null;
  if (!plan) {
    // The server may still hand this plan back (localStorage cleared): don't say "not found" before the first sync.
    if (!ready) return <p role="status" className="body-sm" style={{ color: "var(--ink-muted)" }}>Loading your plan…</p>;
    return (
      <div className="empty">
        <MapPinned aria-hidden />
        <h1 className="title-3">Plan not found</h1>
        <p className="body-sm">We couldn’t find this plan. Plans are saved to this browser and backed up to our server, so try the browser you made it in.</p>
        <Link href="/plans" className="btn btn-secondary">My plans</Link>
      </div>
    );
  }

  const urls = routeUrls(plan.items);
  const total = totalDistanceKm(plan.items);

  async function onShare() {
    if (!plan) return;
    setSharing(true);
    const { url, synced } = await ensureShareUrl(plan.id, window.location.origin);
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      // Clipboard blocked: the panel still shows the link to copy by hand.
    }
    setShare({ url, synced, copied });
    setSharing(false);
  }

  return (
    <>
      <Link href="/plans" className="back-link"><ArrowLeft aria-hidden />My plans</Link>
      <SyncNote />
      <section className="plan" style={{ marginTop: "var(--space-3)" }}>
        <div className="plan-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <label className="live" htmlFor="plan-name">Plan name</label>
            <input
              id="plan-name"
              className="plan-title-input"
              defaultValue={plan.name}
              key={plan.name}
              maxLength={80}
              onBlur={(e) => renamePlan(plan.id, e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            <p className="plan-summary">
              <span><strong>{plan.items.length}</strong> {plan.items.length === 1 ? "stop" : "stops"}</span>
              {plan.items.length > 1 && <span>About <strong>{formatDistance(total)}</strong> in total, in a straight line</span>}
            </p>
          </div>
          <button type="button" className="btn btn-sm btn-secondary" onClick={onShare} disabled={sharing}>
            <Share2 aria-hidden />
            {sharing ? "Sharing…" : "Share plan"}
          </button>
        </div>

        {share && (
          <div className="share-panel" role="status">
            <div className="brand-moment">
              <PoseLg height={96} />
              <p>
                <strong>Let’s go.</strong>{" "}
                {share.synced
                  ? `${share.copied ? "Link copied. " : ""}Anyone with this link can view the plan, including your notes, and save a copy. They can’t change yours.`
                  : "You’re offline, so this is the longer link (without notes). A short link appears here once you’re back online."}
              </p>
            </div>
            <label className="live" htmlFor="share-url">Share link</label>
            <input id="share-url" className="share-url" readOnly value={share.url} onFocus={(e) => e.currentTarget.select()} />
            {!share.copied && (
              <button
                type="button"
                className="btn btn-sm btn-plan"
                style={{ alignSelf: "flex-start" }}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(share.url);
                    setShare({ ...share, copied: true });
                  } catch {
                    // Leave the selectable field for a manual copy.
                  }
                }}
              >
                <Copy aria-hidden />
                Copy link
              </button>
            )}
          </div>
        )}

        {plan.items.length === 0 ? (
          <div className="empty" style={{ padding: "var(--space-6) 0" }}>
            <PoseWtg height={96} />
            <h2 className="title-3">No stops yet</h2>
            <p className="body-sm">Browse places and tap “+” or “Add to plan” to build your route.</p>
            <Link href={plan.destinationSlug ? `/${plan.destinationSlug}` : "/"} className="btn btn-sm btn-primary">Browse places</Link>
          </div>
        ) : (
          <ol className="stops">
            {plan.items.map((item, i) => {
              const next = plan.items[i + 1];
              const noteOpen = !!item.note || openNotes.has(item.placeId);
              return (
                <li
                  key={item.placeId}
                  className="stop-item"
                  data-dragging={drag?.from === i}
                  data-over={!!drag && drag.over === i && drag.from !== i}
                  onDragOver={(e) => {
                    if (!drag) return;
                    e.preventDefault();
                    if (drag.over !== i) setDrag({ ...drag, over: i });
                  }}
                  onDrop={(e) => {
                    if (!drag) return;
                    e.preventDefault();
                    reorderItems(plan.id, drag.from, i);
                    setDrag(null);
                  }}
                >
                  <div className="stop">
                    <span className="stop-num" aria-hidden>{i + 1}</span>
                    <span className="stop-thumb">
                      <span className={`ph ${item.tone === "neutral" ? "" : `ph-${item.tone}`}`}><CategoryIcon category={item.category} /></span>
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="stop-name"><Link href={`/${item.destinationSlug}/${item.slug}`}>{item.name}</Link></span>
                      <span className="stop-meta">{categoryName(item.category)}</span>
                    </span>
                    <span className="stop-tools">
                      <span
                        className="icon-btn stop-handle"
                        title="Drag to reorder"
                        aria-hidden
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(i));
                          const row = e.currentTarget.closest(".stop-item");
                          if (row) e.dataTransfer.setDragImage(row, 16, 16);
                          setDrag({ from: i, over: null });
                        }}
                        onDragEnd={() => setDrag(null)}
                      >
                        <GripVertical aria-hidden />
                      </span>
                      <button type="button" className="icon-btn" aria-label={`Move ${item.name} up`} disabled={i === 0} onClick={() => moveItem(plan.id, i, -1)}><ChevronUp aria-hidden /></button>
                      <button type="button" className="icon-btn" aria-label={`Move ${item.name} down`} disabled={i === plan.items.length - 1} onClick={() => moveItem(plan.id, i, 1)}><ChevronDown aria-hidden /></button>
                      <button type="button" className="icon-btn" aria-label={`Remove ${item.name}`} onClick={() => removeFromPlan(plan.id, item)}><X aria-hidden /></button>
                    </span>
                  </div>
                  <div className="stop-note">
                    {noteOpen ? (
                      <>
                        <label className="live" htmlFor={`note-${i}`}>Note for {item.name}</label>
                        <textarea
                          id={`note-${i}`}
                          className="stop-note-input"
                          rows={2}
                          maxLength={MAX_NOTE}
                          placeholder="A note for yourself (opening time, what to order…)"
                          defaultValue={item.note ?? ""}
                          key={item.note ?? ""}
                          onBlur={(e) => {
                            if (e.target.value.trim() !== (item.note ?? "")) setNote(plan.id, item, e.target.value);
                            if (!e.target.value.trim()) setOpenNotes((s) => { const n = new Set(s); n.delete(item.placeId); return n; });
                          }}
                        />
                      </>
                    ) : (
                      <button type="button" className="note-btn" onClick={() => setOpenNotes((s) => new Set(s).add(item.placeId))}>
                        Add a note<span className="live"> for {item.name}</span>
                      </button>
                    )}
                  </div>
                  {next && (
                    <div className="leg">
                      <Route aria-hidden />
                      {formatDistance(distanceKm(item, next))} in a straight line
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {plan.items.length > 0 && plan.destinationSlug && (
          <Link href={`/${plan.destinationSlug}`} className="btn btn-sm btn-ghost plan-more">
            <Plus aria-hidden />
            Add more places
          </Link>
        )}

        {urls.length > 0 && (
          <div className="route-parts">
            {urls.map((url, i) => (
              <a key={url} className="btn btn-primary" href={url} target="_blank" rel="noopener noreferrer">
                <Route aria-hidden />
                {routePartLabel(i, urls.length, plan.items.length)}
              </a>
            ))}
          </div>
        )}
      </section>

      <div style={{ display: "flex", justifyContent: "center", marginTop: "var(--space-6)" }}>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          style={{ color: "var(--danger)" }}
          onClick={() => {
            deletePlan(plan.id);
            startPageTransition("/plans");
            router.push("/plans");
          }}
        >
          <Trash2 aria-hidden />
          Delete plan
        </button>
      </div>
    </>
  );
}
