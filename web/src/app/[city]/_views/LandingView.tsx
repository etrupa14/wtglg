import Link from "next/link";
import { ArrowRight, ChevronRight, Clock } from "lucide-react";
import { JsonLd } from "@/components/JsonLd";
import { MoreIn } from "@/components/MoreIn";
import { TagIcon } from "@/components/TagIcon";
import { TopicIcon } from "@/components/TopicIcon";
import { shortTagLabel } from "@/lib/places/tag-rules";
import { breadcrumbJsonLd, itemListJsonLd } from "@/lib/seo/structured-data";
import type { Landing } from "@/lib/seo/landing";
import type { StoryEntry } from "@/lib/seo/story";
import { absoluteUrl } from "@/lib/site";

const placePath = (p: { destinationSlug: string; slug: string }) => `/${p.destinationSlug}/${p.slug}`;

/**
 * A topic or neighbourhood landing page ("Date ideas in Pasig", "Where to go in Buting, Pasig") as a short zine
 * article: breadcrumb, eyebrow, heading, an intro written from the real places, then a numbered list. Each entry is
 * the place's name, its neighbourhood, why we like it, and a few facts. Text only: no photo boxes, no placeholders.
 * Places with nothing to say yet sit in one small "Also around here" line under the list.
 */
export function LandingView({ landing }: { landing: Landing }) {
  const { city, entries, others, nearby, neighbourhood, topic } = landing;
  const url = absoluteUrl(landing.path);
  const items = entries.map((e) => ({ name: e.place.name, url: absoluteUrl(placePath(e.place)) }));

  return (
    <article className="results landing story">
      <JsonLd data={[itemListJsonLd(landing.heading, url, items), breadcrumbJsonLd(landing.breadcrumbs.map((b) => ({ name: b.name, url: absoluteUrl(b.path) })))]} />
      <nav className="crumbs" aria-label="Breadcrumb">
        <ol>
          {landing.breadcrumbs.map((b, i) => (
            <li key={b.path}>
              {i < landing.breadcrumbs.length - 1 ? <Link href={b.path}>{b.name}</Link> : <span aria-current="page">{b.name}</span>}
              {i < landing.breadcrumbs.length - 1 && <ChevronRight aria-hidden />}
            </li>
          ))}
        </ol>
      </nav>
      <header className="story-head">
        <p className="landing-eyebrow"><TopicIcon icon={topic.icon} />{topic.label}</p>
        <h1 className="story-title">{landing.heading}</h1>
        <p className="landing-intro">{landing.intro}</p>
      </header>

      {entries.length > 0 ? (
        <ol className="story-list" aria-label={landing.heading}>
          {entries.map((entry, i) => (
            <StoryItem key={entry.place.id} entry={entry} n={i + 1} cityName={city.name} />
          ))}
        </ol>
      ) : (
        <p className="story-empty">We haven&apos;t written these up yet. The spots are below.</p>
      )}

      {others.length > 0 && (
        <p className="story-also">
          <span className="story-also-label">Also around here:</span>{" "}
          {others.map((p, i) => (
            <span key={p.id}>
              <Link href={placePath(p)}>{p.name}</Link>
              {i < others.length - 1 ? ", " : ""}
            </span>
          ))}
        </p>
      )}

      {neighbourhood && nearby.length > 0 && (
        <section className="landing-near" aria-labelledby="near-title">
          <h2 id="near-title" className="section-label">Also near {neighbourhood.name}</h2>
          <ul>
            {nearby.map((p) => (
              <li key={p.id}>
                <Link href={p.href}>{p.name}</Link>
                <span>{[p.area, p.distance, p.time].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <MoreIn id="related-title" title={landing.neighbourhood ? `More around ${landing.neighbourhood.name}` : `More in ${city.name}`} items={landing.related} />
    </article>
  );
}

function StoryItem({ entry, n, cityName }: { entry: StoryEntry; n: number; cityName: string }) {
  const { place, why, facts } = entry;
  const href = placePath(place);
  const hood = place.neighbourhood?.name ?? place.area;
  const hasFacts = facts.chips.length > 0 || facts.price || facts.hours;
  return (
    <li className="story-item">
      <span className="story-num" aria-hidden>{String(n).padStart(2, "0")}</span>
      <div className="story-body">
        <h2 className="story-name">
          <Link href={href}>{place.name}</Link>
        </h2>
        <p className="story-where">{hood ? `${hood}, ${cityName}` : cityName}</p>
        <p className="story-why">{why}</p>
        {hasFacts && (
          <ul className="story-facts" aria-label={`About ${place.name}`}>
            {facts.price && (
              <li className="story-fact story-price">
                <abbr title={facts.price.label}>{shortTagLabel(facts.price.label)}</abbr>
              </li>
            )}
            {facts.chips.map((t) => (
              <li key={t.slug} className="story-fact">
                <TagIcon icon={t.icon} />
                {t.label}
              </li>
            ))}
            {facts.hours && (
              <li className="story-fact story-hours">
                <Clock aria-hidden />
                {facts.hours}
              </li>
            )}
          </ul>
        )}
        <Link href={href} className="story-more">
          See the place<span className="sr-only">: {place.name}</span> <ArrowRight aria-hidden />
        </Link>
      </div>
    </li>
  );
}
