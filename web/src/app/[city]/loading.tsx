import { PoseGr } from "@/components/brand/Poses";

/** Shown instantly while a destination that wasn't pre-built (e.g. one created after deploy) loads. */
export default function DestinationLoading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <header className="results-head">
        <div className="brand-moment is-loading">
          <PoseGr height={96} className="brand-pose-bob" />
          <p className="results-sub">Lacing up…</p>
        </div>
      </header>
    </div>
  );
}
