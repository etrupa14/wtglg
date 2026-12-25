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

export function ApproveReportForm({ id, kind, canHide }: { id: string; kind: string; canHide: boolean }) {
  return (
    <QueueForm action={approveReport}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="kind" value={kind} />
      {canHide && <Tick name="hidePlace" label="Also hide this place from the site" />}
      <div className="admin-actions">
        <Submit>Mark handled</Submit>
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
        <Submit className="btn btn-danger btn-sm">{label}</Submit>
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
