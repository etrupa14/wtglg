"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, Camera, Check, ImagePlus, Loader2 } from "lucide-react";
import "@/styles/photos.css";
import { photoErrorMessage } from "./messages";
import { MAX_UPLOAD_BYTES, PREPARE_MESSAGES, PrepareError, prepareImage, putWithProgress, type PreparedImage } from "./prepare-image";
import type { PhotoUploadActions } from "./types";

type Phase = "idle" | "preparing" | "ready" | "uploading" | "done";
type Stage = "requesting" | "uploading" | "confirming";

const STAGE_TEXT: Record<Stage, string> = {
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
  onDone,
}: {
  placeId: string;
  actions: PhotoUploadActions;
  /** Staff can say who took the photo; visitors can't. */
  showCredit?: boolean;
  successMessage?: string;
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
  const [stage, setStage] = useState<Stage>("requesting");
  const [prepared, setPrepared] = useState<PreparedImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [credit, setCredit] = useState("");
  const [rights, setRights] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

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
    try {
      let photoId = uploadedRef.current;
      if (!photoId) {
        setStage("requesting");
        const req = await actions.requestUpload({
          placeId,
          contentType: prepared.contentType,
          sizeBytes: prepared.blob.size,
          caption: caption.trim() || undefined,
          credit: showCredit ? credit.trim() || undefined : undefined,
          rightsConfirmed: rights,
        });
        if (!req.ok) {
          setError(photoErrorMessage(req.code));
          setPhase("ready");
          return;
        }
        setStage("uploading");
        try {
          await putWithProgress({
            url: req.uploadUrl,
            headers: req.headers,
            blob: prepared.blob,
            onProgress: setProgress,
            onStart: (abort) => (abortRef.current = abort),
          });
        } catch {
          setError("The upload didn't go through. Check your connection and try again.");
          setPhase("ready");
          return;
        } finally {
          abortRef.current = null;
        }
        photoId = req.photoId;
        uploadedRef.current = photoId;
      }
      setStage("confirming");
      setProgress(1);
      const done = await actions.confirmUpload(photoId);
      if (!done.ok) {
        // Upload invalid/missing: the stored copy is unusable, so a retry must start from a fresh request.
        if (done.code !== "unexpected" && done.code !== "rate_limited") uploadedRef.current = null;
        setError(photoErrorMessage(done.code));
        setPhase("ready");
        return;
      }
      setPhase("done");
      onDone?.();
    } catch {
      setError(photoErrorMessage("unexpected"));
      setPhase("ready");
    }
  }

  if (phase === "done") {
    return (
      <div className="pu pu-done" role="status">
        <p className="pu-thanks"><Check aria-hidden /> {successMessage}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>Add another photo</button>
      </div>
    );
  }

  const busy = phase === "uploading";
  const fieldId = (name: string) => `${id}-${name}`;

  return (
    <form className="pu" onSubmit={submit} noValidate>
      <input ref={pickRef} type="file" hidden accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />

      {previewUrl ? (
        <div className="pu-preview">
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob: preview, next/image can't optimise it */}
          <img src={previewUrl} alt="Preview of the photo you chose" />
        </div>
      ) : (
        <div className="pu-pick">
          <button type="button" className="btn btn-secondary" onClick={() => pickRef.current?.click()} disabled={phase === "preparing"}>
            <ImagePlus aria-hidden /> Choose a photo
          </button>
          <button type="button" className="btn btn-secondary pu-camera" onClick={() => cameraRef.current?.click()} disabled={phase === "preparing"}>
            <Camera aria-hidden /> Take a photo
          </button>
          <p className="help">JPEG, PNG or WebP. We shrink it before sending to save your data.</p>
        </div>
      )}

      {phase === "preparing" && (
        <p className="pu-status" role="status"><Loader2 className="pu-spin" aria-hidden /> Preparing your photo…</p>
      )}

      {prepared && (
        <>
          <button type="button" className="pu-change" onClick={() => pickRef.current?.click()} disabled={busy}>Choose a different photo</button>

          <div className="field">
            <label className="field-label" htmlFor={fieldId("caption")}>Caption <span className="pu-opt">(optional)</span></label>
            <input id={fieldId("caption")} className="input" maxLength={300} value={caption} onChange={(e) => setCaption(e.target.value)} disabled={busy} placeholder="What is it? When did you go?" />
          </div>

          {showCredit && (
            <div className="field">
              <label className="field-label" htmlFor={fieldId("credit")}>Credit <span className="pu-opt">(optional)</span></label>
              <input id={fieldId("credit")} className="input" maxLength={200} value={credit} onChange={(e) => setCredit(e.target.value)} disabled={busy} placeholder="Photographer or source" />
            </div>
          )}

          <label className="check pu-rights">
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} disabled={busy} />
            <span>I took this photo, or I have the owner&apos;s permission to share it</span>
          </label>

          {busy && (
            <div className="pu-progress">
              <progress max={1} value={stage === "uploading" ? progress : undefined} aria-label="Upload progress" />
              <p className="help" role="status">{STAGE_TEXT[stage]}{stage === "uploading" ? ` ${Math.round(progress * 100)}%` : ""}</p>
            </div>
          )}

          <button type="submit" className="btn btn-plan pu-submit" disabled={!rights || busy}>
            {busy ? <><Loader2 className="pu-spin" aria-hidden /> {STAGE_TEXT[stage]}</> : "Upload photo"}
          </button>
        </>
      )}

      {error && (
        <p className="error" role="alert"><AlertCircle aria-hidden /> {error}</p>
      )}
    </form>
  );
}
