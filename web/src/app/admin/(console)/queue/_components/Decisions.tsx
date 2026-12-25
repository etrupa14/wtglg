"use client";

import { approveEdit, approveNewPlace, approveReport, merge, reject } from "../actions";
import { Area, Pick, QueueForm, Submit, Text, Tick } from "./QueueForm";

type Option = { value: string; label: string };

export type NewPlaceDefaults = {
  name: string; categoryId: string; area: string; address: string; lat: number; lng: number; description: string; tip: string; phone: string; website: string; hours: string;
};

/** Approve a suggested place, optionally correcting any field first. */
export function ApproveNewPlaceForm({ id, kind, categories, defaults }: { id: string; kind: string; categories: Option[]; defaults: NewPlaceDefaults }) {
  return (
    <QueueForm action={approveNewPlace}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <div className="admin-grid">
        <Text name="name" label="Name" initial={defaults.name} />
        <Pick name="categoryId" label="Category" options={categories} initial={defaults.categoryId} />
        <Text name="area" label="Area" initial={defaults.area} />
        <Text name="address" label="Address" initial={defaults.address} />
        <Text name="lat" label="Latitude" initial={String(defaults.lat)} inputMode="decimal" />
        <Text name="lng" label="Longitude" initial={String(defaults.lng)} inputMode="decimal" />
        <Text name="phone" label="Phone" initial={defaults.phone} />
        <Text name="website" label="Website" initial={defaults.website} />
        <Text name="hours" label="Hours" initial={defaults.hours} />
      </div>
      <Area name="description" label="Description" initial={defaults.description} rows={4} />
      <Text name="tip" label="Tip" initial={defaults.tip} />
      <div className="admin-actions">
        <Submit>Approve and publish</Submit>
      </div>
    </QueueForm>
  );
}

export type EditRow = { field: string; label: string; value: string };

/** Approve an edit: each proposed change can be ticked off or adjusted. */
export function ApproveEditForm({ id, kind, rows, pin }: { id: string; kind: string; rows: EditRow[]; pin: { lat: number; lng: number } | null }) {
  return (
    <QueueForm action={approveEdit}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      {rows.map((r) => (
        <div key={r.field} className="sq-apply">
          <Tick name={`apply_${r.field}`} label={<span className="sr-only">Apply {r.label}</span>} initial />
          <Text name={`value_${r.field}`} label={r.label} initial={r.value} />
        </div>
      ))}
      {pin && (
        <div className="sq-apply">
          <Tick name="apply_location" label={<span className="sr-only">Apply the new pin</span>} initial />
          <div>
            <span className="field-label">Pin</span>
            <p className="help">{pin.lat}, {pin.lng}</p>
            <input type="hidden" name="value_lat" value={pin.lat} />
            <input type="hidden" name="value_lng" value={pin.lng} />
          </div>
        </div>
      )}
      <div className="admin-actions">
        <Submit>Apply ticked changes</Submit>
      </div>
    </QueueForm>
  );
}

export type RequestPhotoOption = { id: string; status: string; credit: string; requested: boolean; previewUrl: string | null };

/**
 * Handle a report. For an owner's unlisting request, hiding the place is ticked by default; for a photo removal
 * request, the photos the requester named are ticked and get rejected (taken off the site at once).
 */
export function ApproveReportForm({ id, kind, canHide, reason, photos = [] }: { id: string; kind: string; canHide: boolean; reason?: string; photos?: RequestPhotoOption[] }) {
  const ownerRequest = reason === "owner_unlist";
  const photoRequest = reason === "photo_removal";
  const removable = photos.filter((p) => p.status !== "rejected");
  return (
    <QueueForm action={approveReport}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      {photoRequest && (
        removable.length ? (
          <fieldset className="sq-photo-pick">
            <legend className="field-label">Take these photos down</legend>
            {removable.map((p) => (
              <Tick
                key={p.id}
                name="removePhoto"
                value={p.id}
                initial={p.requested}
                label={
                  <span className="sq-photo-option">
                    {/* eslint-disable-next-line @next/next/no-img-element -- presigned/staff preview */}
                    {p.previewUrl ? <img src={p.previewUrl} alt="" /> : null}
                    <span>{p.requested ? "Named in the request" : "Not named"} · {p.status}{p.credit ? ` · ${p.credit}` : ""}</span>
                  </span>
                }
              />
            ))}
          </fieldset>
        ) : (
          <p className="help">None of the photos are on the site any more.</p>
        )
      )}
      {canHide && <Tick name="hidePlace" label={ownerRequest ? "Hide this place from the site (the owner asked)" : "Also hide this place from the site"} initial={ownerRequest} />}
      {(ownerRequest || photoRequest) && (
        <>
          <Area name="note" label="Note (optional, kept with the decision)" rows={2} />
          <p className="help">Reply to the requester from the shared mailbox once it&apos;s done.</p>
        </>
      )}
      <div className="admin-actions">
        <Submit>{ownerRequest ? "Done: record the request" : photoRequest ? "Remove ticked photos and close" : "Mark handled"}</Submit>
      </div>
    </QueueForm>
  );
}

export function RejectForm({ id, kind, label }: { id: string; kind: string; label: string }) {
  return (
    <QueueForm action={reject}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <Area name="note" label="Why? (kept with the decision)" rows={2} />
      <div className="admin-actions">
        <Submit className="btn btn-danger">{label}</Submit>
      </div>
    </QueueForm>
  );
}

export function MergeForm({ id, kind, targetPlaceId, name }: { id: string; kind: string; targetPlaceId: string; name: string }) {
  return (
    <QueueForm action={merge} className="admin-inline-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="targetPlaceId" value={targetPlaceId} />
      <Submit className="btn btn-secondary btn-sm">Merge into {name}</Submit>
    </QueueForm>
  );
}
