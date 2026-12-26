"use client";

import { useEffect, useId, useState } from "react";
import { Check } from "lucide-react";
import "@/styles/forms.css";
import "@/styles/photo-batch.css";
import { PHOTO_SOURCES, SOURCE_CHECKLIST, SOURCE_LABELS, SOURCE_STORAGE_KEY, isPhotoSource, type PhotoSource } from "@/lib/photos/source";

/**
 * "Where's this from?": six compact chips (native radios, so arrow keys work). Controlled. `name` makes it part of a
 * plain form (the details form posts `source`); leave it out for client-only state.
 */
export function SourcePicker({
  value,
  onChange,
  name,
  legend = "Where's this from?",
  compact = false,
}: {
  value: PhotoSource | null;
  onChange: (source: PhotoSource) => void;
  name?: string;
  legend?: string;
  compact?: boolean;
}) {
  const uid = useId();
  const group = name ?? `${uid}-source`;
  return (
    <fieldset className={`fm-fieldset src-picker${compact ? " src-picker-compact" : ""}`}>
      <legend className="fm-label">{legend}</legend>
      <div className="fm-chips src-chips">
        {PHOTO_SOURCES.map((s) => (
          <label key={s} className="fm-chip src-chip">
            <input type="radio" className="fm-choice-input" name={group} value={s} checked={value === s} onChange={() => onChange(s)} />
            {SOURCE_LABELS[s]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The short list staff go through before uploading the business's own photos from its socials or website, with the
 * one tick that covers the whole batch. Shown only for those sources; the server refuses the upload without it.
 */
export function SourceChecklist({ checked, onChange, name }: { checked: boolean; onChange: (checked: boolean) => void; name?: string }) {
  return (
    <div className="src-check" role="group" aria-label="Before you upload">
      <p className="src-check-title">Before you upload</p>
      <ul className="src-check-list">
        <li>{SOURCE_CHECKLIST.take}</li>
        <li>Skip {SOURCE_CHECKLIST.skip.slice(0, -1).join(", ")} and {SOURCE_CHECKLIST.skip.at(-1)}.</li>
      </ul>
      <label className="fm-pick fm-pick-box src-check-tick">
        <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="fm-pick-text"><span className="fm-pick-title">{SOURCE_CHECKLIST.tick}</span></span>
        <span className="fm-pick-tick" aria-hidden><Check /></span>
      </label>
    </div>
  );
}

/** The last source this staff browser picked, so the next batch starts there. Null until read (after mount) or when unset. */
export function useRememberedSource(): [PhotoSource | null, (s: PhotoSource) => void] {
  const [source, setSource] = useState<PhotoSource | null>(null);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SOURCE_STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only after mount
      if (isPhotoSource(saved)) setSource(saved);
    } catch {
      // storage blocked: start empty
    }
  }, []);
  const remember = (s: PhotoSource) => {
    setSource(s);
    try {
      window.localStorage.setItem(SOURCE_STORAGE_KEY, s);
    } catch {
      // storage blocked: still works for this page
    }
  };
  return [source, remember];
}
