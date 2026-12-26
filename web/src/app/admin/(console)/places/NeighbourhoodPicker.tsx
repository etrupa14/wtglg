"use client";

import { useState } from "react";
import { AlertCircle, ChevronDown, Plus, X } from "lucide-react";

export type NeighbourhoodChoice = { id: string; name: string; aliases: string[] };

/** Marks a suggested name in the list's values, next to real neighbourhood ids. */
const NEW = "new:";

/**
 * The place's neighbourhood: what locals call that part of the city ("Buting"), not an address. A list of the
 * city's neighbourhoods, plus "Add new" (the new name is created on save, or matched to an existing one by name or
 * alias; from a collaborator it is kept as text for the reviewer to add). Well-known names not added yet are listed under "Suggestions" and work
 * the same way: created on save. Without a city the list is disabled. Posts `neighbourhoodId` ("" = none) and `newNeighbourhood`.
 */
export function NeighbourhoodPicker({
  options,
  suggestions,
  value,
  onChange,
  canAdd,
  legacyArea,
  error,
  cityName,
}: {
  options: NeighbourhoodChoice[];
  suggestions: string[];
  value: string;
  onChange: (id: string) => void;
  canAdd: boolean;
  /** Free-text area saved before neighbourhoods existed (kept until a neighbourhood is picked). */
  legacyArea: string;
  error?: string;
  /** Unset until a city is chosen. */
  cityName?: string;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [suggested, setSuggested] = useState("");
  // Once saved, a suggestion leaves the suggestions and is a real neighbourhood: keep it picked by its new id.
  const suggestion = suggestions.includes(suggested) ? suggested : "";
  // An id from a previously chosen city isn't in this list: never post it.
  const current = suggested && !suggestion ? options.find((o) => o.name === suggested)?.id : value;
  const picked = options.some((o) => o.id === current) ? current! : "";
  const match = draft.trim()
    ? options.find((o) => [o.name, ...o.aliases].some((n) => n.toLowerCase() === draft.trim().toLowerCase()))
    : undefined;
  const describedBy = [error ? "e-neighbourhoodId" : "h-neighbourhoodId"].join(" ");

  return (
    <div className="pf-field hood-picker">
      <div className="pf-label-row">
        <label className="pf-label" htmlFor="f-neighbourhoodId">
          Neighbourhood
          <span className="pf-optional">Optional</span>
        </label>
      </div>
      {!adding ? (
        <div className="as-select">
          <input type="hidden" name="neighbourhoodId" value={suggestion ? "" : picked} />
          {suggestion && <input type="hidden" name="newNeighbourhood" value={suggestion} />}
          <select
            id="f-neighbourhoodId"
            className="input"
            disabled={!cityName}
            value={suggestion ? `${NEW}${suggestion}` : picked}
            onChange={(e) => {
              const next = e.target.value;
              const isNew = next.startsWith(NEW);
              setSuggested(isNew ? next.slice(NEW.length) : "");
              onChange(isNew ? "" : next);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
          >
            <option value="">{!cityName ? "Pick a city first" : options.length || suggestions.length ? "None" : `None yet in ${cityName}`}</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
            {suggestions.length > 0 && (
              <optgroup label="Suggestions">
                {suggestions.map((name) => (
                  <option key={name} value={`${NEW}${name}`}>{name}</option>
                ))}
              </optgroup>
            )}
          </select>
          <ChevronDown aria-hidden />
        </div>
      ) : (
        <>
          <input type="hidden" name="neighbourhoodId" value={match?.id ?? ""} />
          <div className="hood-picker-new">
            <input
              id="f-neighbourhoodId"
              name={match ? undefined : "newNeighbourhood"}
              className="input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="e.g. Buting"
              maxLength={60}
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
            />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setAdding(false); setDraft(""); }}>
              <X aria-hidden /> Cancel
            </button>
          </div>
        </>
      )}
      {error ? (
        <p className="error" id="e-neighbourhoodId"><AlertCircle aria-hidden /> {error}</p>
      ) : (
        <p className="help" id="h-neighbourhoodId">
          {adding
            ? match
              ? `Already listed as ${match.name}. We'll use that.`
              : "Saved as this place's neighbourhood."
            : suggestion
              ? `New here. ${suggestion} is saved as this place's neighbourhood.`
              : "What locals call this part of the city, like Buting or Kapitolyo. Not the street address."}
          {legacyArea && !picked && !suggestion && !adding && <> Saved before as “{legacyArea}”: pick or add it.</>}
        </p>
      )}
      {canAdd && !adding && (
        <button type="button" className="pf-suggest" onClick={() => { setAdding(true); setSuggested(""); setDraft(legacyArea); }}>
          <Plus aria-hidden /> Add a new neighbourhood
        </button>
      )}
    </div>
  );
}
