"use client";

import { useActionState, useId, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import { idle, type ActionState } from "../../_lib/form";
import { SourceChecklist, SourcePicker } from "@/components/photos/SourcePicker";
import { autoCredit, isPhotoSource, needsChecklist, type PhotoSource } from "@/lib/photos/source";
import { changePhotoStatus, makeCoverPhoto, reprocessPhotoAction, savePhotoDetails } from "./actions";

type Action = (prev: ActionState, formData: FormData) => Promise<ActionState>;

function Feedback({ state }: { state: ActionState }) {
  if (state.error) return <p className="error" role="alert"><AlertCircle aria-hidden /> {state.error}</p>;
  if (state.ok && state.message) return <p className="admin-ok" role="status"><Check aria-hidden /> {state.message}</p>;
  return null;
}

/** One button = one server action. Feedback shows under the button row of its card. */
function ActionButton({ action, fields, label, className, disabled, title }: {
  action: Action;
  fields: Record<string, string>;
  label: string;
  className: string;
  disabled?: boolean;
  title?: string;
}) {
  const [state, formAction, pending] = useActionState(action, idle);
  return (
    <form action={formAction}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button type="submit" className={className} disabled={disabled || pending} title={title}>{label}</button>
      <span className="ph-feedback"><Feedback state={state} /></span>
    </form>
  );
}

export type ControlsPhoto = { id: string; placeId: string; status: "pending" | "approved" | "rejected"; isCover: boolean; processed: boolean };

/** Decision buttons for one photo. `compact` hides cover and re-process (the review page only decides). */
export function PhotoControls({ photo, compact = false }: { photo: ControlsPhoto; compact?: boolean }) {
  const base = { photoId: photo.id, placeId: photo.placeId };
  const status = (s: "pending" | "approved" | "rejected") => ({ ...base, status: s });
  return (
    <div className="ph-card-actions">
      {photo.status !== "approved" && (
        <ActionButton
          action={changePhotoStatus}
          fields={status("approved")}
          label="Approve"
          className="btn btn-primary btn-sm"
          disabled={!photo.processed}
          title={photo.processed ? undefined : "Still processing: it can be approved once its sizes are ready"}
        />
      )}
      {photo.status !== "rejected" && <ActionButton action={changePhotoStatus} fields={status("rejected")} label="Reject" className="btn btn-danger btn-sm" />}
      {photo.status !== "pending" && <ActionButton action={changePhotoStatus} fields={status("pending")} label="Back to pending" className="btn btn-secondary btn-sm" />}
      {!compact && photo.status === "approved" && !photo.isCover && (
        <ActionButton action={makeCoverPhoto} fields={base} label="Set as cover" className="btn btn-secondary btn-sm" />
      )}
      {!compact && photo.status !== "rejected" && (
        <ActionButton action={reprocessPhotoAction} fields={base} label="Re-process" className="btn btn-ghost btn-sm" />
      )}
    </div>
  );
}

/**
 * Caption, credit, link to the post and where it's from. Unique ids per card (many cards share a page). Switching to a
 * social or website source shows the checklist and its tick (the server checks it too). An empty credit is filled in
 * from the source ("Yohannes Cafe on Instagram").
 */
export function PhotoDetailsForm({
  photo,
}: {
  photo: { id: string; placeId: string; caption: string; credit: string; sourceUrl: string | null; source?: PhotoSource | null; placeName?: string };
}) {
  const [state, formAction, pending] = useActionState(savePhotoDetails, idle);
  const uid = useId();
  const v = (name: string, initial: string) => state.values?.[name] ?? initial;
  const echoed = state.values?.source;
  const [source, setSource] = useState<PhotoSource | null>(isPhotoSource(echoed) ? echoed : (photo.source ?? null));
  const [checked, setChecked] = useState(false);
  const changedToBorrowed = source !== (photo.source ?? null) && needsChecklist(source);
  const field = (name: "caption" | "credit" | "sourceUrl", label: string, initial: string, type = "text", placeholder?: string) => (
    <div className="field">
      <label className="field-label" htmlFor={`${uid}-${name}`}>{label}</label>
      <input
        id={`${uid}-${name}`}
        name={name}
        type={type}
        className="input"
        defaultValue={v(name, initial)}
        key={v(name, initial)}
        placeholder={placeholder}
        aria-invalid={state.fieldErrors?.[name] ? true : undefined}
        aria-describedby={state.fieldErrors?.[name] ? `${uid}-${name}-e` : undefined}
      />
      {state.fieldErrors?.[name] && <p className="error" id={`${uid}-${name}-e`}><AlertCircle aria-hidden /> {state.fieldErrors[name]}</p>}
    </div>
  );
  return (
    <form action={formAction} className="ph-card-edit" noValidate>
      <input type="hidden" name="photoId" value={photo.id} />
      <input type="hidden" name="placeId" value={photo.placeId} />
      {photo.placeName !== undefined && (
        <>
          <SourcePicker value={source} onChange={setSource} name="source" compact />
          {changedToBorrowed && <SourceChecklist checked={checked} onChange={setChecked} name="checklistConfirmed" />}
        </>
      )}
      {field("caption", "Caption", photo.caption)}
      {field("credit", "Credit", photo.credit, "text", source && photo.placeName ? autoCredit(source, photo.placeName) : undefined)}
      {field("sourceUrl", "Link to the post", photo.sourceUrl ?? "", "url", "https://")}
      <div className="admin-actions">
        <button type="submit" className="btn btn-secondary btn-sm" disabled={pending || (changedToBorrowed && !checked)}>Save details</button>
        <Feedback state={state.fieldErrors ? { ...state, error: undefined } : state} />
      </div>
    </form>
  );
}
