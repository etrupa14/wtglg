import { scoreTone } from "@/lib/seo/score";

/** A place's SEO score (0–100) from `seo_place_scores`; "–" until the SEO job has scored it. */
export function ScoreChip({ score }: { score: number | null | undefined }) {
  if (score === null || score === undefined) {
    return <span className="score-chip none" title="Not scored yet">–<span className="sr-only"> SEO score not computed yet</span></span>;
  }
  return (
    <span className={`score-chip ${scoreTone(score)}`} title={`SEO score ${score}/100`}>
      {score}<span className="sr-only"> out of 100 SEO score</span>
    </span>
  );
}
