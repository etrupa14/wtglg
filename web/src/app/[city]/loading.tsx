/** Shown instantly while a destination that wasn't pre-built (e.g. one created after deploy) loads. */
export default function DestinationLoading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <header className="results-head">
        <p className="results-sub">Loading places…</p>
      </header>
    </div>
  );
}
