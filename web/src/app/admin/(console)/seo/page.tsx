import type { Metadata } from "next";
import Link from "next/link";
import { requireCanAnywhere } from "@/lib/auth/session";
import { MIN_INDEXABLE_PLACES, listSeoPages, listSeoScores } from "@/lib/seo/admin";
import { ScoreChip } from "../../_components/ScoreChip";
import { RefreshButton } from "./RefreshButton";

export const metadata: Metadata = { title: "SEO" };

const fmt = (d: Date) => d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });

/**
 * What search engines can find: every topic and neighbourhood page with its place count (live from 3 places,
 * waiting below that), and every place's score with what would raise it. Filled by the SEO job (src/lib/seo/job.ts),
 * which runs after place changes and nightly.
 */
export default async function SeoPage() {
  const staff = await requireCanAnywhere("place.edit");
  const scope = staff.role === "admin" || staff.scopedDestinationIds.length === 0 ? undefined : [...staff.scopedDestinationIds];
  const [pages, scores] = await Promise.all([listSeoPages(scope), listSeoScores(scope)]);
  const live = pages.filter((p) => p.indexable);
  const avg = scores.length ? Math.round(scores.reduce((s, r) => s + r.score, 0) / scores.length) : null;

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">SEO</h1>
        <RefreshButton />
      </div>
      <p className="help">
        Pages go live for search once they have {MIN_INDEXABLE_PLACES} places with a &ldquo;why we like it&rdquo; note (or a description). Places without one still show on
        the page, under &ldquo;Also around here&rdquo;, but don&apos;t count. Chains never count. Updates run after every place change, and nightly.
      </p>

      <div className="seo-summary">
        <div><strong>{live.length}</strong><span>pages live</span></div>
        <div><strong>{pages.length - live.length}</strong><span>waiting for places</span></div>
        <div><strong>{avg ?? "–"}</strong><span>average place score</span></div>
      </div>

      <section aria-labelledby="seo-pages">
        <h2 className="admin-h2" id="seo-pages">Pages</h2>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Page</th><th>Link</th><th>Status</th><th className="num">Places</th><th className="num">With a note</th><th>Last change</th></tr></thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.path}>
                  <td>{p.label}</td>
                  <td><Link className="admin-link" href={p.path} target="_blank">{p.path}</Link></td>
                  <td>
                    {p.indexable
                      ? <span className="seo-status live">Live</span>
                      : <span className="seo-status waiting">Waiting · needs {Math.max(1, MIN_INDEXABLE_PLACES - p.notedCount)} more with a note</span>}
                  </td>
                  <td className="num">{p.placeCount}</td>
                  <td className="num">{p.notedCount}</td>
                  <td className="admin-muted">{fmt(p.lastmod)}</td>
                </tr>
              ))}
              {pages.length === 0 && <tr><td colSpan={6} className="admin-muted">No pages yet. They appear as approved places come in.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="seo-scores" style={{ marginTop: "var(--space-8)" }}>
        <h2 className="admin-h2" id="seo-scores">Place scores</h2>
        <p className="help">Lowest first. The &ldquo;why we like it&rdquo; note and the description come first: topic pages print them, and only places with one count.</p>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Place</th><th>Score</th><th>What would help</th></tr></thead>
            <tbody>
              {scores.map((s) => (
                <tr key={s.placeId}>
                  <td>
                    <Link className="admin-link" href={`/admin/places/${s.citySlug}/${s.slug}`}>{s.name}</Link>
                    <div className="admin-muted">{s.city} · {s.status}</div>
                  </td>
                  <td><ScoreChip score={s.score} /></td>
                  <td>
                    {s.missing.length ? (
                      <ol className="seo-tips">
                        {s.missing.slice(0, 3).map((m, i) => (
                          <li key={m} className={i === 0 ? "seo-tip-first" : undefined}>
                            {i === 0 && <strong className="seo-tip-badge">Do this first</strong>} {m}
                          </li>
                        ))}
                      </ol>
                    ) : <span className="admin-muted">Nothing. It&apos;s complete.</span>}
                  </td>
                </tr>
              ))}
              {scores.length === 0 && <tr><td colSpan={3} className="admin-muted">No scores yet. Press Refresh all now.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
