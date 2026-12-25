"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertTriangle, Loader2, SearchCheck } from "lucide-react";
import { ActionForm, CheckboxField, Field, SelectField, TextField } from "../../_components/ActionForm";
import { checkDuplicates, createPlaceAction, updatePlaceAction, type DuplicateCheck } from "./actions";
import { parseLatLng, splitPastedCoordinates } from "./coordinates";
import { StatusBadge } from "./StatusBadge";

type Option = { id: string; name: string };

export type PlaceFormValues = {
  id: string;
  name: string;
  destinationName: string;
  categoryId: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  tip: string;
  hours: string;
  phone: string;
  website: string;
  isHiddenGem: boolean;
  isCommunityPick: boolean;
};

type Props = {
  destinations: Option[];
  categories: Option[];
  /** Destinations where this staff member may also approve (the server still decides). */
  approvableDestinationIds: string[];
  initial?: PlaceFormValues;
};

const DEBOUNCE_MS = 600;

function IntentButton({ intent, className, children }: { intent: string; className: string; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="intent" value={intent} className={className} disabled={pending}>
      {children}
    </button>
  );
}

function TextAreaField({ name, label, initial, help, rows = 4 }: { name: string; label: string; initial?: string; help?: string; rows?: number }) {
  // Controlled, so React's post-submit form reset doesn't wipe what was typed after a failed save.
  const [value, setValue] = useState(initial ?? "");
  return (
    <Field name={name} label={label} help={help}>
      <textarea id={`f-${name}`} name={name} className="input admin-textarea" rows={rows} value={value} onChange={(e) => setValue(e.target.value)} />
    </Field>
  );
}

/** Both lat and lng boxes accept "9.7869, 126.1563" pasted from Google Maps. */
function splitOnPaste(e: React.ClipboardEvent<HTMLInputElement>) {
  const pair = parseLatLng(e.clipboardData.getData("text"));
  const form = e.currentTarget.form;
  if (!pair || !form) return;
  e.preventDefault();
  const lat = form.elements.namedItem("lat") as HTMLInputElement;
  const lng = form.elements.namedItem("lng") as HTMLInputElement;
  lat.value = String(pair.lat);
  lng.value = String(pair.lng);
  e.currentTarget.dispatchEvent(new Event("input", { bubbles: true }));
}

export function PlaceForm({ destinations, categories, approvableDestinationIds, initial }: Props) {
  const editing = Boolean(initial);
  const [canApprove, setCanApprove] = useState(approvableDestinationIds.length > 0 && destinations.length === 1 && approvableDestinationIds.includes(destinations[0].id));
  const [check, setCheck] = useState<DuplicateCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function runCheck(form: HTMLFormElement) {
    const raw = splitPastedCoordinates(Object.fromEntries(new FormData(form))) as Record<string, string>;
    const name = (raw.name ?? "").trim();
    const hasCoords = (raw.lat ?? "").trim() !== "" && (raw.lng ?? "").trim() !== "";
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    if (name.length < 2 || !hasCoords || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      latest.current++;
      setChecking(false);
      setCheck(null);
      return;
    }
    const mine = ++latest.current;
    setChecking(true);
    let result: DuplicateCheck;
    try {
      result = await checkDuplicates({
        name, lat, lng,
        destinationId: raw.destinationId || undefined,
        address: raw.address, phone: raw.phone, website: raw.website,
        facebook: raw.facebook, instagram: raw.instagram, threads: raw.threads, googlePlaceId: raw.googlePlaceId,
      });
    } catch {
      result = { ok: false };
    }
    if (mine !== latest.current) return; // a newer check superseded this one
    setChecking(false);
    setCheck(result);
  }

  function onInput(e: FormEvent<HTMLDivElement>) {
    const form = (e.target as HTMLElement).closest("form");
    if (!form) return;
    const target = e.target as HTMLInputElement;
    if (target.name === "destinationId") setCanApprove(approvableDestinationIds.includes(target.value));
    if (editing) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void runCheck(form), DEBOUNCE_MS);
  }

  return (
    <ActionForm action={editing ? updatePlaceAction : createPlaceAction} className="admin-stack">
      {initial && <input type="hidden" name="id" value={initial.id} />}
      <div className="admin-stack" onInput={onInput}>
        <fieldset className="admin-fieldset">
          <legend className="admin-h2">Basics</legend>
          <div className="admin-grid">
            <TextField name="name" label="Name" initial={initial?.name} autoComplete="off" />
            {editing ? (
              <div className="field">
                <span className="field-label">Destination</span>
                <p className="admin-readonly">{initial?.destinationName}</p>
                <p className="help">A place stays in its destination. Merge it into a place elsewhere if it was filed wrongly.</p>
              </div>
            ) : (
              <SelectField
                name="destinationId"
                label="Destination"
                options={[{ value: "", label: "Choose a destination…" }, ...destinations.map((d) => ({ value: d.id, label: d.name }))]}
                initial={destinations.length === 1 ? destinations[0].id : ""}
              />
            )}
            <SelectField
              name="categoryId"
              label="Category"
              options={[{ value: "", label: "Choose a category…" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
              initial={initial?.categoryId ?? ""}
            />
            <TextField name="area" label="Area" initial={initial?.area} help="Barangay or neighbourhood, e.g. Tourism Road." />
          </div>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend className="admin-h2">Location</legend>
          <TextField name="address" label="Address" initial={initial?.address} />
          <div className="admin-grid">
            <TextField name="lat" label="Latitude" inputMode="decimal" initial={initial?.lat} onPaste={splitOnPaste} help="Paste “9.7869, 126.1563” from Google Maps into either box." />
            <TextField name="lng" label="Longitude" inputMode="decimal" initial={initial?.lng} onPaste={splitOnPaste} />
          </div>
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend className="admin-h2">Details</legend>
          <TextAreaField name="description" label="Description" initial={initial?.description} help="Up to 2000 characters." />
          <div className="admin-grid">
            <TextField name="tip" label="Local tip" initial={initial?.tip} help="One short line, up to 300 characters." />
            <TextField name="hours" label="Opening hours" initial={initial?.hours} help="Free text, e.g. Daily 7am–10pm." />
          </div>
          <CheckboxField name="isHiddenGem" label="Hidden gem" initial={initial?.isHiddenGem} />
          <CheckboxField name="isCommunityPick" label="Community pick" initial={initial?.isCommunityPick} />
        </fieldset>

        <fieldset className="admin-fieldset">
          <legend className="admin-h2">Contact and links</legend>
          <div className="admin-grid">
            <TextField name="phone" label="Phone" inputMode="tel" initial={initial?.phone} />
            <TextField name="website" label="Website" inputMode="url" initial={initial?.website} />
            {!editing && (
              <>
                <TextField name="facebook" label="Facebook page" inputMode="url" />
                <TextField name="instagram" label="Instagram" help="Link or @handle." />
                <TextField name="threads" label="Threads" help="Link or @handle." />
                <TextField name="googlePlaceId" label="Google place id" help="Starts with ChIJ…" />
              </>
            )}
          </div>
          {editing && <p className="help">Phone and website also identify the place. Facebook, Instagram, Threads and Google ids are set when a place is created or merged.</p>}
        </fieldset>
      </div>

      {!editing && <DuplicatePanel check={check} checking={checking} />}

      <div className="admin-actions">
        {editing ? (
          <IntentButton intent="save" className="btn btn-ink btn-sm">Save changes</IntentButton>
        ) : (
          <>
            <IntentButton intent="pending" className="btn btn-secondary btn-sm">Save as pending</IntentButton>
            {canApprove && <IntentButton intent="approve" className="btn btn-primary btn-sm">Save and approve</IntentButton>}
          </>
        )}
      </div>
    </ActionForm>
  );
}

function DuplicatePanel({ check, checking }: { check: DuplicateCheck | null; checking: boolean }) {
  return (
    <section className="dup-panel" aria-labelledby="dup-h" aria-live="polite" aria-busy={checking}>
      <h2 className="admin-h2" id="dup-h">
        {checking ? <Loader2 className="dup-spin" aria-hidden /> : <SearchCheck aria-hidden />} Duplicate check
      </h2>
      {!check && !checking && <p className="help">Enter a name and coordinates and we&apos;ll look for places that may already exist.</p>}
      {check && !check.ok && <p className="help">The check is unavailable right now. You can still save; identifiers are checked when you save.</p>}
      {check?.ok && check.matches.length === 0 && !checking && <p className="help">No similar places found nearby or with the same links.</p>}
      {check?.ok && check.matches.length > 0 && (
        <ul className="dup-list">
          {check.matches.map((m) => (
            <li key={m.id} className={`dup-item${m.sameIdentifier ? " dup-item-strong" : ""}`}>
              <div className="dup-head">
                {m.canOpen ? (
                  <Link href={`/admin/places/${m.id}`} target="_blank" rel="noopener" className="admin-link">{m.name}</Link>
                ) : (
                  <strong>{m.name}</strong>
                )}
                <StatusBadge status={m.status} />
                <span className="badge dup-score">{Math.round(m.score * 100)}% match</span>
              </div>
              <p className="help">{[m.destinationName, m.address].filter(Boolean).join(" · ")}</p>
              <p className="help">{m.reasons.join(" · ")}</p>
              {m.sameIdentifier && (
                <p className="error">
                  <AlertTriangle aria-hidden /> Same phone, website or link: saving will be refused. Open this place instead.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
