"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { ActionForm } from "../../_components/ActionForm";
import { mergePlaceAction, searchMergeTargets, type MergeTarget } from "./actions";
import { StatusBadge } from "./StatusBadge";

type Props = {
  placeId: string;
  placeName: string;
  placeStatus: string;
  counts: { photos: number; identifiers: number; planItems: number };
};

function MergeButton({ disabled, children }: { disabled: boolean; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-ink btn-sm" disabled={disabled || pending}>
      {children}
    </button>
  );
}

export function MergePanel({ placeId, placeName, placeStatus, counts }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MergeTarget[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [failedSearch, setFailedSearch] = useState(false);
  const [chosen, setChosen] = useState<MergeTarget | null>(null);
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function onQuery(value: string) {
    setQuery(value);
    clearTimeout(timer.current);
    const q = value.trim();
    const mine = ++latest.current;
    if (q.length < 2) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      try {
        const found = await searchMergeTargets(q, placeId);
        if (mine !== latest.current) return; // a newer search superseded this one
        setResults(found);
        setFailedSearch(false);
      } catch {
        if (mine === latest.current) setFailedSearch(true);
      } finally {
        if (mine === latest.current) setSearching(false);
      }
    }, 300);
  }

  const blocked = chosen && placeStatus === "approved" && chosen.status !== "approved";

  return (
    <ActionForm action={mergePlaceAction} className="admin-stack">
      <input type="hidden" name="id" value={placeId} />
      <div className="note">
        <p className="help">
          Use this when <strong>{placeName}</strong> is a duplicate of another place. Everything useful moves to the place you keep:
          its photos ({counts.photos}), identifiers such as phone and links ({counts.identifiers}) and trip-plan entries ({counts.planItems}).
          The old link redirects to the kept place, and {placeName} becomes read-only (merged). The kept place&apos;s own cover photo and details are not changed.
        </p>
      </div>

      <div className="field">
        <label className="field-label" htmlFor="merge-search">Find the place to keep</label>
        <input
          id="merge-search"
          type="search"
          className="input"
          value={query}
          autoComplete="off"
          placeholder="Type at least 2 letters of its name"
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        />
      </div>

      <div aria-live="polite" className="merge-results">
        {searching && <p className="help">Searching…</p>}
        {failedSearch && <p className="error">Search failed. Try again.</p>}
        {!searching && results?.length === 0 && <p className="help">No matching places you can merge into.</p>}
        {results && results.length > 0 && (
          <fieldset className="merge-list">
            <legend className="field-label">Keep this place</legend>
            {results.map((r) => (
              <label key={r.id} className="merge-option">
                <input type="radio" name="targetId" value={r.id} checked={chosen?.id === r.id} onChange={() => setChosen(r)} />
                <span>
                  <strong>{r.name}</strong> <StatusBadge status={r.status} />
                  <span className="help">{[r.destinationName, r.address].filter(Boolean).join(" · ")}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </div>

      {chosen && (
        <p className={blocked ? "error" : "help"} role="status">
          {blocked
            ? `${placeName} is published, so ${chosen.name} must be approved first (it is ${chosen.status}).`
            : `${placeName} will be folded into ${chosen.name}. This can't be undone from here.`}
        </p>
      )}
      {chosen && !results?.some((r) => r.id === chosen.id) && <input type="hidden" name="targetId" value={chosen.id} />}

      <div className="admin-actions">
        <MergeButton disabled={!chosen || Boolean(blocked)}>{chosen ? `Merge into ${chosen.name}` : "Merge"}</MergeButton>
      </div>
    </ActionForm>
  );
}
