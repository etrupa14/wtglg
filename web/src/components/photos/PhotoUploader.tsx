"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Camera, Check, ImagePlus, Loader2 } from "lucide-react";
import "@/styles/photos.css";
import "@/styles/forms.css";
import { MAX_UPLOAD_BYTES, PREPARE_MESSAGES, PrepareError, prepareImage, type PreparedImage } from "./prepare-image";
import type { PhotoUploadActions } from "./types";
import { runUpload, type UploadStage } from "./upload-pipeline";

type Phase = "idle" | "preparing" | "ready" | "uploading" | "done";

const STAGE_TEXT: Record<UploadStage, string> = {
  requesting: "Getting ready…",
  uploading: "Uploading…",
  confirming: "Finishing up…",
};

/**
 * Pick or take a photo, shrink it in the browser, confirm rights, then: request a presigned URL
 * (server action) -> PUT straight to storage -> confirm (server action). The server derives who is
 * uploading; nothing about identity is sent from here.
 */
export function PhotoUploader({
  placeId,
  actions,
  showCredit = false,
  successMessage = "Thanks — it'll appear after review.",
  rightsLabel = "I took this photo, or I have the owner's permission to share it",
  onDone,
}: {
  placeId: string;
  actions: PhotoUploadActions;
  /** Staff can say who took the photo; visitors can't. */
  showCredit?: boolean;
  successMessage?: string;
  /** The rights checkbox wording (a business confirms it owns the photos). */
  rightsLabel?: string;
  /** Called after a successful upload (staff pages refresh their grid). */
  onDone?: () => void;
}) {
  const id = useId();
  const pickRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<(() => void) | null>(null);
  const requestRef = useRef(0); // ignore a slow decode when the person has picked something newer
  /** Set once the object is in storage, so a failed confirm retries only the confirm. */
  const uploadedRef = useRef<string | null>(null);

  const [phase, setPhase] = useState<Phase>("idle");
  const [stage, setStage] = useState<UploadStage>("requesting");
  const [prepared, setPrepared] = useState<PreparedImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [credit, setCredit] = useState("");
  const [rights, setRights] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => () => abortRef.current?.(), []);
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function reset() {
    uploadedRef.current = null;
    setPrepared(null);
    setPreviewUrl(null);
    setCaption("");
    setCredit("");
    setRights(false);
    setProgress(0);
    setError(null);
    setPhase("idle");
  }

  async function onPick(file: File | undefined) {
    if (!file) return;
    const mine = ++requestRef.current;
    uploadedRef.current = null;
    setError(null);
    setPrepared(null);
    setPreviewUrl(null);
    setPhase("preparing");
    try {
      const result = await prepareImage(file);
      if (mine !== requestRef.current) return;
      if (result.blob.size > MAX_UPLOAD_BYTES) throw new PrepareError("too_large");
      setPrepared(result);
      setPreviewUrl(URL.createObjectURL(result.blob));
      setPhase("ready");
    } catch (err) {
      if (mine !== requestRef.current) return;
      setError(PREPARE_MESSAGES[err instanceof PrepareError ? err.code : "unreadable"]);
      setPhase("idle");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!prepared || !rights || phase === "uploading") return;
    setError(null);
    setPhase("uploading");
    setProgress(0);
    const outcome = await runUpload({
      actions,
      fields: {
        placeId,
        caption: caption.trim() || undefined,
        credit: showCredit ? credit.trim() || undefined : undefined,
        rightsConfirmed: rights,
      },
      prepared,
      resumeId: uploadedRef.current,
      onStage: setStage,
      onProgress: setProgress,
      onAbortable: (abort) => (abortRef.current = abort),
    });
    if (!outcome.ok) {
      uploadedRef.current = outcome.resumeId;
      setError(outcome.message);
      setPhase("ready");
      return;
    }
    uploadedRef.current = outcome.photoId;
    setPhase("done");
    onDone?.();
  }

  if (phase === "done") {
    return (
      <div className="fm-done" role="status">
        <p className="fm-done-title"><Check aria-hidden /> {successMessage}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>Add another photo</button>
      </div>
    );
  }

  const busy = phase === "uploading";
  const fieldId = (name: string) => `${id}-${name}`;

  return (
    <form className="fm" onSubmit={submit} noValidate>
      <input ref={pickRef} type="file" hidden accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />

      {previewUrl ? (
        <div className="fm-preview">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob: preview, next/image can't optimise it */}
          <img src={previewUrl} alt="Preview of the photo you chose" />
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => pickRef.current?.click()} disabled={busy}>Choose a different photo</button>
        </div>
      ) : (
        <div
          className="fm-drop"
          data-over={dragOver || undefined}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); void onPick(e.dataTransfer.files?.[0]); }}
        >
          <span className="fm-drop-icon"><ImagePlus aria-hidden /></span>
          <div className="fm-drop-actions">
            <button type="button" className="btn btn-secondary" onClick={() => pickRef.current?.click()} disabled={phase === "preparing"}>
              <ImagePlus aria-hidden /> Choose a photo
            </button>
            <button type="button" className="btn btn-secondary fm-camera" onClick={() => cameraRef.current?.click()} disabled={phase === "preparing"}>
              <Camera aria-hidden /> Take a photo
            </button>
          </div>
          <p className="help">Drop one here, or choose. JPEG, PNG or WebP; we shrink it to save your data.</p>
        </div>
      )}

      {phase === "preparing" && (
        <p className="fm-status" role="status"><Loader2 className="fm-spin" aria-hidden /> Preparing your photo…</p>
      )}

      {prepared && (
        <>
          <div className="fm-field">
            <div className="fm-label-row">
              <label className="fm-label" htmlFor={fieldId("caption")}>Caption <span className="fm-optional">Optional</span></label>
              <span className="fm-counter">{caption.length} / 300</span>
            </div>
            <input id={fieldId("caption")} className="input fm-input" maxLength={300} value={caption} onChange={(e) => setCaption(e.target.value)} disabled={busy} placeholder="What is it? When did you go?" />
          </div>

          {showCredit && (
            <div className="fm-field">
              <label className="fm-label" htmlFor={fieldId("credit")}>Credit <span className="fm-optional">Optional</span></label>
              <input id={fieldId("credit")} className="input fm-input" maxLength={200} value={credit} onChange={(e) => setCredit(e.target.value)} disabled={busy} placeholder="Photographer or source" />
            </div>
          )}

          <label className="fm-pick fm-pick-box fm-pick-rights">
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} disabled={busy} />
            <span className="fm-pick-text"><span className="fm-pick-title">{rightsLabel}</span></span>
            <span className="fm-pick-tick" aria-hidden><Check /></span>
          </label>
          <p className="help fm-fine">
            We show it with the place and resize or crop it to fit; it stays yours, and you can ask us to take it down any time.
            Don&apos;t upload photos where people can be recognised without their OK. <Link href="/terms#your-content">Terms</Link> · <Link href="/privacy#photos">Privacy</Link>
          </p>

          {busy && (
            <div className="fm-progress">
              <progress max={1} value={stage === "uploading" ? progress : undefined} aria-label="Upload progress" />
              <p className="help" role="status">{STAGE_TEXT[stage]}{stage === "uploading" ? ` ${Math.round(progress * 100)}%` : ""}</p>
            </div>
          )}

          <button type="submit" className="btn btn-plan" disabled={!rights || busy}>
            {busy ? <><Loader2 className="fm-spin" aria-hidden /> {STAGE_TEXT[stage]}</> : "Upload photo"}
          </button>
        </>
      )}

      {error && (
        <p className="error" role="alert"><AlertCircle aria-hidden /> {error}</p>
      )}
    </form>
  );
}
