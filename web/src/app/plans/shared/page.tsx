import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MapPinned } from "lucide-react";
import { getDestination, getPlacesByRefs } from "@/lib/data";
import { categoryName } from "@/lib/categories";
import { toPlanItem } from "@/components/plan-item";
import { CategoryIcon } from "@/components/CategoryIcon";
import { routeUrls } from "@/lib/maps";
import { CopyPlanButton } from "./CopyPlanButton";

const MAX_STOPS = 20;

export const metadata: Metadata = { title: "Shared plan" };

export default function SharedPlanPage({ searchParams }: PageProps<"/plans/shared">) {
  return (
    <div className="wrap" style={{ maxWidth: 720, padding: "var(--space-6) var(--space-4) var(--space-12)" }}>
      <Link href="/" className="back-link"><ArrowLeft aria-hidden />Home</Link>
      <Suspense>
        <SharedPlan searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function SharedPlan({ searchParams }: { searchParams: PageProps<"/plans/shared">["searchParams"] }) {
  const sp = await searchParams;
  const name = typeof sp.name === "string" ? sp.name.slice(0, 80) : "Shared plan";
  // A repeated stop is dropped: stops are keyed by place. Capped, and resolved in one query.
  const refs = [...new Set(typeof sp.stops === "string" ? sp.stops.split(",") : [])]
    .slice(0, MAX_STOPS)
    .flatMap((ref) => {
      const [destinationSlug, slug, ...rest] = ref.split("/");
      return destinationSlug && slug && !rest.length ? [{ destinationSlug, slug }] : [];
    });
  const places = await getPlacesByRefs(refs);

  if (!places.length) {
    return (
      <div className="empty">
        <MapPinned aria-hidden />
        <h1 className="title-3">This plan link is empty</h1>
        <p className="body-sm">The places in it may have been removed.</p>
      </div>
    );
  }

  const destination = await getDestination(places[0].destinationSlug);
  const items = places.map(toPlanItem);
  const urls = routeUrls(items);

  return (
    <section className="plan" style={{ marginTop: "var(--space-3)" }}>
      <div className="plan-head">
        <div>
          <h1 className="plan-title">{name}</h1>
          <p className="plan-sub">Shared plan · {items.length} {items.length === 1 ? "stop" : "stops"}{destination ? ` · ${destination.name}` : ""}</p>
        </div>
      </div>
      <ol className="stops">
        {items.map((item, i) => (
          <li key={item.placeId} className="stop" style={{ gridTemplateColumns: "32px 56px minmax(0, 1fr)" }}>
            <span className="stop-num" aria-hidden>{i + 1}</span>
            <span className="stop-thumb"><span className={`ph ${item.tone === "neutral" ? "" : `ph-${item.tone}`}`}><CategoryIcon category={item.category} /></span></span>
            <span>
              <span className="stop-name"><Link href={`/${item.destinationSlug}/${item.slug}`}>{item.name}</Link></span>
              <span className="stop-meta">{categoryName(item.category)}</span>
            </span>
          </li>
        ))}
      </ol>
      <CopyPlanButton name={name} destinationSlug={items[0].destinationSlug} items={items} />
      <div className="route-parts">
        {urls.map((url, i) => (
          <a key={url} className="btn btn-secondary" href={url} target="_blank" rel="noopener noreferrer">
            {urls.length === 1 ? (items.length === 1 ? "Navigate in Google Maps" : "Open route in Google Maps") : `Open route part ${i + 1} of ${urls.length}`}
          </a>
        ))}
      </div>
    </section>
  );
}
