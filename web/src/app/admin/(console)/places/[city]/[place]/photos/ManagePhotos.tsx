"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Check, EyeOff, GripVertical, Star, X } from "lucide-react";
import "@/styles/photos.css";
import "@/styles/photo-batch.css";
import { PhotoControls, PhotoDetailsForm } from "../../../../photos/PhotoControls";
import { batchPhotoStatusAction, makeMainPhotoAction, reorderPhotosAction } from "./actions";
import { SOURCE_LABELS, type PhotoSource } from "@/lib/photos/source";

export type ManagePhoto = {
  id: string;
  placeId: string;
  status: "pending" | "approved" | "rejected";
  isCover: boolean;
  processed: boolean;
  caption: string;
  credit: string;
  sourceUrl: string | null;
  source: PhotoSource | null;
  placeName: string;
  previewUrl: string | null;
  /** Who sent it and when, already formatted. */
  meta: string;
};

const STATUS_LABEL = { pending: "Pending", approved: "Approved", rejected: "Rejected" } as const;
const MAX_BATCH = 50;

/**
 * The place's photos as a grid: select several and approve, reject or hide them together, make one the main
 * photo, and put them in order (drag the grip with mouse, finger or pen; the arrow buttons do the same for
 * keyboard and small screens). Visitors see approved photos in this order, main photo first.
 * Every action goes through the server, which checks the place, the permission and each photo.
 */
export function ManagePhotos({ placeId, photos, canModerate }: { placeId: string; photos: ManagePhoto[]; canModerate: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const serverOrder = photos.map((p) => p.id).join(",");
  const [order, setOrder] = useState(() => photos.map((p) => p.id));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [failures, setFailures] = useState<Map<string, string>>(new Map());
  const [announce, setAnnounce] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const dragStart = useRef<string[] | null>(null);

  // A refresh brings a new list (uploads, decisions): follow the server and drop selections of photos that are gone.
  const [syncedOrder, setSyncedOrder] = useState(serverOrder);
  if (syncedOrder !== serverOrder) {
    const ids = serverOrder ? serverOrder.split(",") : [];
    setSyncedOrder(serverOrder);
    setOrder(ids);
    setSelected((s) => new Set([...s].filter((id) => ids.includes(id))));
  }

  const byId = new Map(photos.map((p) => [p.id, p]));
  const list = order.map((id) => byId.get(id)).filter((p): p is ManagePhoto => !!p);
  const labelOf = (p: ManagePhoto) => p.caption || `Photo ${list.indexOf(p) + 1}`;
  const selectedIds = list.filter((p) => selected.has(p.id)).map((p) => p.id);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_BATCH) next.add(id);
      return next;
    });
  }

  function decide(status: "approved" | "rejected" | "pending", ids: string[]) {
    setMessage(null);
    setFailures(new Map());
    startTransition(async () => {
      const res = await batchPhotoStatusAction(placeId, ids, status);
      if (!res.ok) {
        setMessage({ kind: "error", text: res.message });
        return;
      }
      const bad = res.results.filter((r) => !r.ok);
      const good = res.results.length - bad.length;
      const noun = good === 1 ? "photo" : "photos";
      const parts = [{ approved: `Approved ${good} ${noun}.`, rejected: `Rejected ${good} ${noun}.`, pending: `Moved ${good} ${noun} back to pending.` }[status]];
      if (res.mainPhotoId) parts.push("It's now the main photo.");
      if (bad.length) parts.push(`${bad.length} couldn't be changed.`);
      setMessage({ kind: bad.length ? "error" : "ok", text: parts.join(" ") });
      setFailures(new Map(res.results.flatMap((r) => (r.ok ? [] : [[r.id, r.message] as [string, string]]))));
      // Keep the ones that failed selected so they can be retried; clear the rest.
      setSelected(new Set(bad.map((r) => r.id)));
      router.refresh();
    });
  }

  function makeMain(photo: ManagePhoto) {
    setMessage(null);
    setFailures(new Map());
    startTransition(async () => {
      if (photo.status !== "approved") {
        const approved = await batchPhotoStatusAction(placeId, [photo.id], "approved");
        const first = approved.ok ? approved.results[0] : null;
        if (!approved.ok || (first && !first.ok)) {
          const text = !approved.ok ? approved.message : first && !first.ok ? first.message : "Couldn't approve it.";
          setFailures(new Map([[photo.id, text]]));
          setMessage({ kind: "error", text });
          return;
        }
        if (approved.mainPhotoId === photo.id) {
          setMessage({ kind: "ok", text: "Approved. It's now the main photo." });
          router.refresh();
          return;
        }
      }
      const res = await makeMainPhotoAction(placeId, photo.id);
      if (!res.ok) {
        setFailures(new Map([[photo.id, res.message]]));
        setMessage({ kind: "error", text: res.message });
        return;
      }
      setMessage({ kind: "ok", text: "Now the main photo." });
      router.refresh();
    });
  }

  function persist(next: string[], previous: string[]) {
    startTransition(async () => {
      const res = await reorderPhotosAction(placeId, next);
      if (!res.ok) {
        setOrder(previous);
        setMessage({ kind: "error", text: `Couldn't save the new order. ${res.message}` });
        return;
      }
      router.refresh();
    });
  }

  /** The main photo always shows first, so it keeps position 0 and can't be moved. */
  const movable = (p: ManagePhoto) => canModerate && !p.isCover;

  function moveBy(id: string, delta: -1 | 1) {
    const from = order.indexOf(id);
    const to = from + delta;
    const floor = byId.get(order[0])?.isCover ? 1 : 0;
    if (to < floor || to >= order.length) return;
    const next = [...order];
    next.splice(to, 0, next.splice(from, 1)[0]);
    setOrder(next);
    const p = byId.get(id)!;
    setAnnounce(`${labelOf(p)} moved to position ${to + 1} of ${order.length}.`);
    persist(next, order);
  }

  function onGripDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (e.button !== 0 || pending) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart.current = order;
    setDragging(id);
  }
  function onGripMove(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (dragging !== id) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-pm-id]")?.dataset.pmId;
    if (!over || over === id) return;
    const overPhoto = byId.get(over);
    if (!overPhoto || overPhoto.isCover) return;
    setOrder((current) => {
      const from = current.indexOf(id);
      const to = current.indexOf(over);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    });
  }
  function onGripUp(id: string) {
    if (dragging !== id) return;
    setDragging(null);
    const before = dragStart.current;
    dragStart.current = null;
    if (before && before.join(",") !== order.join(",")) {
      setAnnounce(`${labelOf(byId.get(id)!)} moved to position ${order.indexOf(id) + 1} of ${order.length}.`);
      persist(order, before);
    }
  }
  function onGripCancel() {
    if (dragStart.current) setOrder(dragStart.current);
    dragStart.current = null;
    setDragging(null);
  }

  if (photos.length === 0) return <p className="help" role="status">No photos yet.</p>;

  const allSelected = selectedIds.length === Math.min(list.length, MAX_BATCH);

  return (
    <div className="pm">
      {canModerate && (
        <div className="pm-toolbar">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(allSelected ? new Set() : new Set(list.slice(0, MAX_BATCH).map((p) => p.id)))}>
            {allSelected ? "Clear selection" : "Select all"}
          </button>
          <p className="help">Tick photos to approve, reject or hide them together. Reorder with the arrows or by dragging the handle.</p>
        </div>
      )}

      {message && (
        <p className={message.kind === "ok" ? "admin-ok" : "error"} role={message.kind === "ok" ? "status" : "alert"}>
          {message.kind === "ok" ? <Check aria-hidden /> : <AlertCircle aria-hidden />} {message.text}
        </p>
      )}
      <p className="pm-sr" role="status" aria-live="polite">{announce}</p>

      <ul className="pm-grid">
        {list.map((photo, index) => {
          const isSelected = selected.has(photo.id);
          const failure = failures.get(photo.id);
          return (
            <li key={photo.id} className="pm-tile" data-pm-id={photo.id} data-selected={isSelected || undefined} data-dragging={dragging === photo.id || undefined}>
              <div className="pm-media">
                {photo.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived presigned URL, not optimisable by next/image
                  <img src={photo.previewUrl} alt={photo.caption || `Photo ${index + 1}`} loading="lazy" draggable={false} />
                ) : (
                  <span>No preview yet</span>
                )}
                {canModerate && (
                  <label className="pm-check">
                    <input type="checkbox" checked={isSelected} onChange={() => toggle(photo.id)} aria-label={`Select ${labelOf(photo)}`} disabled={pending} />
                    <span className="pm-check-box" aria-hidden><Check /></span>
                  </label>
                )}
                {photo.isCover && <span className="badge badge-gem pm-main"><Star aria-hidden /> Main photo</span>}
                <span className={`badge badge-${photo.status} pm-status`}>
                  {photo.status === "pending" && !photo.processed ? "Processing" : STATUS_LABEL[photo.status]}
                </span>
              </div>

              <div className="pm-foot">
                <p className="pm-meta" title={photo.meta}>{photo.caption || photo.meta}</p>
                <div className="pm-tools">
                  {movable(photo) ? (
                    <>
                      <button type="button" className="icon-btn pm-icon" onClick={() => moveBy(photo.id, -1)} aria-label={`Move ${labelOf(photo)} earlier`} disabled={pending || index <= (list[0]?.isCover ? 1 : 0)}>
                        <ArrowLeft aria-hidden />
                      </button>
                      <button type="button" className="icon-btn pm-icon" onClick={() => moveBy(photo.id, 1)} aria-label={`Move ${labelOf(photo)} later`} disabled={pending || index >= list.length - 1}>
                        <ArrowRight aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="icon-btn pm-icon pm-grip"
                        aria-label={`Drag ${labelOf(photo)} to reorder`}
                        onPointerDown={(e) => onGripDown(e, photo.id)}
                        onPointerMove={(e) => onGripMove(e, photo.id)}
                        onPointerUp={() => onGripUp(photo.id)}
                        onPointerCancel={onGripCancel}
                      >
                        <GripVertical aria-hidden />
                      </button>
                    </>
                  ) : null}
                </div>
                {canModerate && !photo.isCover && photo.status !== "rejected" && (photo.status === "approved" || photo.processed) && (
                  <button type="button" className="btn btn-secondary btn-sm pm-make" onClick={() => makeMain(photo)} disabled={pending}>
                    <Star aria-hidden /> {photo.status === "approved" ? "Make main" : "Approve & make main"}
                  </button>
                )}
              </div>

              {failure && <p className="error pm-fail" role="alert"><AlertCircle aria-hidden /> {failure}</p>}

              <details className="pm-more">
                <summary>Details</summary>
                <p className="help">{photo.meta} · {photo.source ? `From: ${SOURCE_LABELS[photo.source]}` : "Source not set"}</p>
                <PhotoDetailsForm photo={photo} />
                {canModerate && <PhotoControls photo={photo} />}
              </details>
            </li>
          );
        })}
      </ul>

      {canModerate && selectedIds.length > 0 && (
        <div className="pm-bar" role="region" aria-label="Selected photos">
          <p className="pm-bar-count"><strong>{selectedIds.length}</strong> selected</p>
          <div className="pm-bar-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => decide("approved", selectedIds)} disabled={pending}><Check aria-hidden /> Approve</button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => decide("rejected", selectedIds)} disabled={pending}><X aria-hidden /> Reject</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => decide("pending", selectedIds)} disabled={pending}><EyeOff aria-hidden /> Hide</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())} disabled={pending}>Clear</button>
          </div>
        </div>
      )}
    </div>
  );
}
