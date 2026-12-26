"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Check, ImagePlus, Loader2, RotateCcw, X } from "lucide-react";
import "@/styles/photos.css";
import "@/styles/forms.css";
import "@/styles/place-form.css";
import "@/styles/photo-batch.css";
import { MAX_UPLOAD_BYTES, PREPARE_MESSAGES, PrepareError, prepareImage, type PreparedImage } from "./prepare-image";
import { PHOTO_SOURCES, SOURCE_LABELS, autoCredit, effectiveSource, isPhotoSource, isPostUrl, needsChecklist, type PhotoSource } from "@/lib/photos/source";
import { SourceChecklist, SourcePicker, useRememberedSource } from "./SourcePicker";
import type { PhotoUploadActions } from "./types";
import { runUpload, type UploadStage } from "./upload-pipeline";

/** Photos per batch: keeps a batch inside the staff upload limit and the browser's memory. */
export const MAX_BATCH_FILES = 30;
/** Files sent at the same time. */
const CONCURRENCY = 3;
const POLL_MS = 2000;
/** After this long without a result we stop watching; the photo is still on its way and shows in the grid. */
const GIVE_UP_MS = 3 * 60 * 1000;

export type BatchProgress = { id: string; status: "pending" | "approved" | "rejected"; processed: boolean };

type ItemStatus = "preparing" | "ready" | "queued" | "sending" | "processing" | "done" | "error";
type Item = {
  key: string;
  name: string;
  status: ItemStatus;
  stage: UploadStage;
  progress: number;
  error: string | null;
  caption: string;
  /** This photo's own source; null = the batch's. */
  source: PhotoSource | null;
  previewUrl: string | null;
  prepared: PreparedImage | null;
  /** In storage already (only the confirm failed): retry repeats just that step. */
  resumeId: string | null;
  photoId: string | null;
  /** What the photo ended up as, for the done label. */
  outcome: "published" | "review" | "slow" | null;
  processedPolls: number;
  sentAt: number;
};

const STAGE_TEXT: Record<UploadStage, string> = { requesting: "Getting ready…", uploading: "Uploading", confirming: "Finishing up…" };
const OUTCOME_TEXT = { published: "Published", review: "Ready for review", slow: "Still processing, it will appear below" } as const;

/**
 * Many photos at once for staff: each file gets its own row (thumbnail, progress, status, retry) and is sent
 * through the same prepare -> request -> PUT -> confirm pipeline as the single uploader, three at a time.
 * Credit, the rights tick and "Publish when ready" are shared by the batch; a caption per file is optional.
 * "Where's this from?" is picked once for the batch (remembered in this browser) and can be changed per photo; an
 * empty credit becomes "{Place} on Instagram" and so on, on the server. Photos from the business's socials or website
 * need the checklist tick (one per batch), which the server checks again.
 */

export function BatchPhotoUploader({
  placeId,
  placeName,
  actions,
  getProgress,
  canPublish = false,
  onSettled,
}: {
  placeId: string;
  /** For the automatic credit shown as the credit's placeholder. */
  placeName: string;
  actions: PhotoUploadActions;
  /** Where the given photos are in processing (server action). */
  getProgress: (placeId: string, photoIds: string[]) => Promise<BatchProgress[]>;
  /** The staff member holds photo.approve here: offer "Publish when ready" (the server checks again). */
  canPublish?: boolean;
  /** Called when everything sent so far has finished, so the page can refresh its grid. */
  onSettled?: () => void;
}) {
  const uid = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [credit, setCredit] = useState("");
  const [rights, setRights] = useState(false);
  const [source, setSource] = useRememberedSource();
  const [postUrl, setPostUrl] = useState("");
  const [checked, setChecked] = useState(false);
  const [publish, setPublish] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Read at the moment a file is sent, so changing them mid-batch applies to files not yet sent.
  const settings = useRef({ credit, rights, publish: publish && canPublish, source, postUrl, checked });
  useEffect(() => {
    settings.current = { credit, rights, publish: publish && canPublish, source, postUrl, checked };
  }, [credit, rights, publish, canPublish, source, postUrl, checked]);

  const started = useRef(new Set<string>());
  const aborts = useRef(new Map<string, () => void>());
  const urls = useRef(new Set<string>());
  const itemsRef = useRef<Item[]>([]);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  const settledCount = useRef(0);

  const patch = useCallback((key: string, change: Partial<Item>) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...change } : i))), []);

  useEffect(() => {
    const live = aborts.current;
    const objectUrls = urls.current;
    return () => {
      live.forEach((abort) => abort());
      objectUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const sending = items.some((i) => i.status === "queued" || i.status === "sending");
  useEffect(() => {
    if (!sending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sending]);

  // ---- choosing files: decode and shrink one at a time (memory), each row shows "Preparing" until it is ready.
  const prepareChain = useRef<Promise<void>>(Promise.resolve());
  function addFiles(list: FileList | File[] | null) {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    const room = Math.max(0, MAX_BATCH_FILES - itemsRef.current.length);
    const accepted = files.slice(0, room);
    setNotice(accepted.length < files.length ? `A batch holds up to ${MAX_BATCH_FILES} photos. ${files.length - accepted.length} left out; send this batch, then add the rest.` : null);
    const fresh: Item[] = accepted.map((f) => ({
      key: crypto.randomUUID(), name: f.name, status: "preparing", stage: "requesting", progress: 0, error: null, caption: "", source: null,
      previewUrl: null, prepared: null, resumeId: null, photoId: null, outcome: null, processedPolls: 0, sentAt: 0,
    }));
    setItems((all) => [...all, ...fresh]);
    accepted.forEach((file, i) => {
      const key = fresh[i].key;
      prepareChain.current = prepareChain.current.then(async () => {
        if (!itemsRef.current.some((x) => x.key === key)) return; // removed while waiting
        try {
          const prepared = await prepareImage(file);
          if (prepared.blob.size > MAX_UPLOAD_BYTES) throw new PrepareError("too_large");
          const previewUrl = URL.createObjectURL(prepared.blob);
          urls.current.add(previewUrl);
          patch(key, { prepared, previewUrl, status: "ready" });
        } catch (err) {
          patch(key, { status: "error", error: PREPARE_MESSAGES[err instanceof PrepareError ? err.code : "unreadable"] });
        }
      });
    });
  }

  function remove(key: string) {
    const item = itemsRef.current.find((i) => i.key === key);
    if (!item || item.status === "sending") return;
    if (item.previewUrl) {
      URL.revokeObjectURL(item.previewUrl);
      urls.current.delete(item.previewUrl);
    }
    started.current.delete(key);
    setItems((all) => all.filter((i) => i.key !== key));
  }

  // ---- sending: a small pool. Starting is driven by state, `started` guards against starting a file twice.
  const send = useCallback(
    async (item: Item) => {
      const { credit: c, publish: p, source: batchSource, postUrl: link, checked: tick } = settings.current;
      const src = effectiveSource(batchSource, item.source);
      patch(item.key, { status: "sending", stage: "requesting", progress: 0, error: null });
      const outcome = await runUpload({
        actions,
        fields: {
          placeId,
          caption: item.caption.trim() || undefined,
          credit: c.trim() || undefined,
          ...(src ? { source: src } : {}),
          ...(isPostUrl(link) ? { sourceUrl: link.trim() } : {}),
          ...(needsChecklist(src) && tick ? { checklistConfirmed: true } : {}),
          rightsConfirmed: true,
          ...(p ? { publishWhenReady: true } : {}),
        },
        prepared: item.prepared!,
        resumeId: item.resumeId,
        onStage: (stage) => patch(item.key, { stage }),
        onProgress: (progress) => patch(item.key, { progress }),
        onAbortable: (abort) => (abort ? aborts.current.set(item.key, abort) : aborts.current.delete(item.key)),
      });
      started.current.delete(item.key);
      if (outcome.ok) patch(item.key, { status: "processing", photoId: outcome.photoId, resumeId: null, sentAt: Date.now(), processedPolls: 0 });
      else patch(item.key, { status: "error", error: outcome.message, resumeId: outcome.resumeId });
    },
    [actions, patch, placeId],
  );

  useEffect(() => {
    const active = items.filter((i) => i.status === "sending").length;
    let free = CONCURRENCY - active;
    for (const item of items) {
      if (free <= 0) break;
      if (item.status !== "queued" || started.current.has(item.key)) continue;
      started.current.add(item.key);
      free--;
      void send(item);
    }
  }, [items, send]);

  // The checklist is needed as soon as one photo still to send comes from the business's socials or website.
  const toSend = items.filter((i) => i.status === "ready" || i.status === "queued" || i.status === "error");
  const missingSource = toSend.some((i) => !effectiveSource(source, i.source));
  const checklistNeeded = toSend.some((i) => needsChecklist(effectiveSource(source, i.source)));
  const linkInvalid = postUrl.trim() !== "" && !isPostUrl(postUrl);
  const canStart = rights && !missingSource && (!checklistNeeded || checked) && !linkInvalid;

  function startBatch() {
    if (!canStart) return;
    setItems((all) => all.map((i) => (i.status === "ready" ? { ...i, status: "queued" } : i)));
  }
  function retry(key: string) {
    started.current.delete(key);
    patch(key, { status: "queued", error: null });
  }

  // ---- processing: poll the server for photos that were sent.
  const watching = items.filter((i) => i.status === "processing" && i.photoId).length > 0;
  useEffect(() => {
    if (!watching) return;
    let stop = false;
    const tick = async () => {
      const waiting = itemsRef.current.filter((i) => i.status === "processing" && i.photoId);
      if (waiting.length === 0) return;
      let rows: BatchProgress[] = [];
      try {
        rows = await getProgress(placeId, waiting.map((i) => i.photoId!));
      } catch {
        return; // try again on the next tick
      }
      if (stop) return;
      const byId = new Map(rows.map((r) => [r.id, r]));
      setItems((all) =>
        all.map((i) => {
          if (i.status !== "processing" || !i.photoId) return i;
          const r = byId.get(i.photoId);
          if (r?.status === "approved") return { ...i, status: "done", outcome: "published" };
          if (r?.status === "rejected") return { ...i, status: "done", outcome: "review" };
          // Processed but not approved: either it was never meant to be, or the job is about to approve it (a few polls).
          if (r?.processed && (!settings.current.publish || i.processedPolls >= 3)) return { ...i, status: "done", outcome: "review" };
          if (Date.now() - i.sentAt > GIVE_UP_MS) return { ...i, status: "done", outcome: "slow" };
          return r?.processed ? { ...i, processedPolls: i.processedPolls + 1 } : i;
        }),
      );
    };
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [watching, getProgress, placeId]);

  // Refresh the grid once, when nothing is in flight any more and something new finished.
  const doneCount = items.filter((i) => i.status === "done").length;
  const inFlight = items.some((i) => i.status === "queued" || i.status === "sending" || i.status === "processing");
  useEffect(() => {
    if (inFlight || doneCount === settledCount.current) return;
    settledCount.current = doneCount;
    onSettled?.();
  }, [inFlight, doneCount, onSettled]);

  const ready = items.filter((i) => i.status === "ready").length;
  const preparing = items.some((i) => i.status === "preparing");
  const failed = items.filter((i) => i.status === "error" && i.prepared).length;
  const finished = items.filter((i) => i.status === "done");

  function clearFinished() {
    for (const i of finished) {
      if (i.previewUrl) {
        URL.revokeObjectURL(i.previewUrl);
        urls.current.delete(i.previewUrl);
      }
    }
    settledCount.current = 0;
    setItems((all) => all.filter((i) => i.status !== "done"));
  }

  const full = items.length >= MAX_BATCH_FILES;

  return (
    <div className="fm bu">
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
        onChange={(e) => {
          addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <div
        className="fm-drop bu-drop"
        data-over={dragOver || undefined}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
      >
        <span className="fm-drop-icon"><ImagePlus aria-hidden /></span>
        <div className="fm-drop-actions">
          <button type="button" className="btn btn-secondary" onClick={() => inputRef.current?.click()} disabled={full}>
            <ImagePlus aria-hidden /> {items.length ? "Add more photos" : "Choose photos"}
          </button>
        </div>
        <p className="help">Drop up to {MAX_BATCH_FILES} here, or choose. JPEG, PNG or WebP; each one is shrunk before it is sent.</p>
      </div>

      {notice && <p className="help" role="status">{notice}</p>}

      {items.length > 0 && (
        <ul className="bu-list" aria-label="Photos in this batch">
          {items.map((item) => (
            <li key={item.key} className="bu-row" data-status={item.status}>
              <div className="bu-thumb">
                {item.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local blob: preview, next/image can't optimise it
                  <img src={item.previewUrl} alt="" />
                ) : item.status === "preparing" ? (
                  <Loader2 className="fm-spin" aria-hidden />
                ) : (
                  <AlertCircle aria-hidden />
                )}
              </div>
              <div className="bu-main">
                <p className="bu-name" title={item.name}>{item.name}</p>
                <RowStatus item={item} />
                {item.source && item.status !== "ready" && item.status !== "queued" ? <p className="bu-status">From: {SOURCE_LABELS[item.source]}</p> : null}
                {item.status === "ready" || item.status === "queued" ? (
                  <details className="bu-caption">
                    <summary>{item.source ? `Caption · ${SOURCE_LABELS[item.source]}` : "Caption & source"}</summary>
                    <label className="fm-label" htmlFor={`${uid}-${item.key}-src`}>Where&apos;s {item.name} from?</label>
                    <select
                      id={`${uid}-${item.key}-src`}
                      className="input fm-input bu-src"
                      value={item.source ?? ""}
                      onChange={(e) => patch(item.key, { source: isPhotoSource(e.target.value) ? e.target.value : null })}
                    >
                      <option value="">Same as the batch{source ? ` (${SOURCE_LABELS[source]})` : ""}</option>
                      {PHOTO_SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
                    </select>
                    <label className="fm-label" htmlFor={`${uid}-${item.key}`}>Caption for {item.name} <span className="fm-optional">Optional</span></label>
                    <input
                      id={`${uid}-${item.key}`}
                      className="input fm-input"
                      maxLength={300}
                      value={item.caption}
                      onChange={(e) => patch(item.key, { caption: e.target.value })}
                      placeholder="What is it?"
                    />
                  </details>
                ) : null}
              </div>
              <div className="bu-side">
                {item.status === "error" && item.prepared && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => retry(item.key)} aria-label={`Retry ${item.name}`}>
                    <RotateCcw aria-hidden /> Retry
                  </button>
                )}
                {item.status !== "sending" && item.status !== "processing" && item.status !== "done" && (
                  <button type="button" className="icon-btn bu-remove" onClick={() => remove(item.key)} aria-label={`Remove ${item.name}`}>
                    <X aria-hidden />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <>
          <SourcePicker value={source} onChange={setSource} />
          {missingSource && <p className="help">Pick where these are from. You can change it per photo under &ldquo;Caption &amp; source&rdquo;.</p>}

          <div className="fm-field">
            <label className="fm-label" htmlFor={`${uid}-post`}>Link to the post <span className="fm-optional">Optional</span></label>
            <input
              id={`${uid}-post`}
              className="input fm-input"
              type="url"
              inputMode="url"
              maxLength={2000}
              value={postUrl}
              onChange={(e) => setPostUrl(e.target.value)}
              placeholder="https://"
              aria-invalid={linkInvalid || undefined}
              aria-describedby={linkInvalid ? `${uid}-post-e` : undefined}
            />
            {linkInvalid && <p className="error" id={`${uid}-post-e`}><AlertCircle aria-hidden /> Use a link starting with http:// or https://.</p>}
          </div>

          <div className="fm-field">
            <label className="fm-label" htmlFor={`${uid}-credit`}>Credit for the whole batch <span className="fm-optional">Optional</span></label>
            <input
              id={`${uid}-credit`}
              className="input fm-input"
              maxLength={200}
              value={credit}
              onChange={(e) => setCredit(e.target.value)}
              placeholder={source ? autoCredit(source, placeName) : "Photographer or source"}
            />
            {source && !credit.trim() && <p className="help">Left empty, each photo is credited &ldquo;{autoCredit(source, placeName)}&rdquo; (or its own source&apos;s credit).</p>}
          </div>

          {checklistNeeded && <SourceChecklist checked={checked} onChange={setChecked} />}

          {canPublish && (
            <label className="pf-toggle bu-toggle">
              <span className="pf-toggle-text">
                <strong className="pf-toggle-title">Publish when ready</strong>
                <span className="help">Approve each photo once it is processed. If this place has no main photo, the first one published becomes it.</span>
              </span>
              <input type="checkbox" role="switch" className="pf-switch" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
            </label>
          )}

          <label className="fm-pick fm-pick-box fm-pick-rights">
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} />
            <span className="fm-pick-text"><span className="fm-pick-title">I took these photos, or I have the owner&apos;s permission to share them</span></span>
            <span className="fm-pick-tick" aria-hidden><Check /></span>
          </label>
          <p className="help fm-fine">
            We show them with the place and resize or crop them to fit. Don&apos;t upload photos where people can be recognised without their OK. <Link href="/terms#your-content">Terms</Link> · <Link href="/privacy#photos">Privacy</Link>
          </p>

          <div className="bu-actions">
            <button type="button" className="btn btn-plan" onClick={startBatch} disabled={!canStart || ready === 0 || preparing}>
              {preparing ? <><Loader2 className="fm-spin" aria-hidden /> Preparing…</> : ready === 0 ? "Upload photos" : `Upload ${ready} ${ready === 1 ? "photo" : "photos"}`}
            </button>
            {finished.length > 0 && !inFlight && (
              <button type="button" className="btn btn-ghost" onClick={clearFinished}>Clear finished</button>
            )}
          </div>
          {failed > 0 && !inFlight && <p className="error" role="alert"><AlertCircle aria-hidden /> {failed} {failed === 1 ? "photo" : "photos"} didn&apos;t go through. Retry them above.</p>}
          <p className="help" role="status" aria-live="polite">
            {inFlight ? `${items.filter((i) => i.status === "done").length} of ${items.filter((i) => i.status !== "error" && i.status !== "ready" && i.status !== "preparing").length} finished` : ""}
          </p>
        </>
      )}
    </div>
  );
}

function RowStatus({ item }: { item: Item }) {
  switch (item.status) {
    case "preparing":
      return <p className="bu-status">Preparing…</p>;
    case "ready":
      return <p className="bu-status">Ready</p>;
    case "queued":
      return <p className="bu-status">Waiting…</p>;
    case "sending":
      return (
        <div className="bu-status">
          <progress max={1} value={item.stage === "uploading" ? item.progress : undefined} aria-label={`Upload progress for ${item.name}`} />
          <span>{STAGE_TEXT[item.stage]}{item.stage === "uploading" ? ` ${Math.round(item.progress * 100)}%` : ""}</span>
        </div>
      );
    case "processing":
      return <p className="bu-status"><Loader2 className="fm-spin" aria-hidden /> Processing…</p>;
    case "done":
      return <p className="bu-status bu-ok"><Check aria-hidden /> {OUTCOME_TEXT[item.outcome ?? "review"]}</p>;
    case "error":
      return <p className="bu-status bu-error" role="alert"><AlertCircle aria-hidden /> {item.error}</p>;
  }
}
