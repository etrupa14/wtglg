import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MapPinned } from "lucide-react";
import { getSharedPlan } from "@/lib/plans/server";
import { routePartLabel } from "@/lib/plans/model";
import { routeUrls } from "@/lib/maps";
import { categoryName } from "@/lib/categories";
import { CategoryIcon } from "@/components/CategoryIcon";
import { CopyPlanButton } from "@/app/plans/shared/CopyPlanButton";
import "@/styles/plans.css";

// A share link is for the people it was sent to, not for search engines.
export const metadata: Metadata = { title: "Shared plan", robots: { index: false, follow: false } };

export default function SharedTokenPage({ params }: PageProps<"/p/[token]">) {
  return (
    <div className="wrap" style={{ maxWidth: 720, padding: "var(--space-6) var(--space-4) var(--space-12)" }}>
      <Link href="/" className="back-link"><ArrowLeft aria-hidden />Home</Link>
      <Suspense fallback={<p role="status" className="body-sm" style={{ color: "var(--ink-muted)" }}>Loading plan…</p>}>
        <SharedPlan params={params} />
      </Suspense>
    </div>
  );
}

async function SharedPlan({ params }: { params: PageProps<"/p/[token]">["params"] }) {
  const { token } = await params;
  const plan = await getSharedPlan(token);

  if (!plan) {
    return (
      <div className="empty">
        <MapPinned aria-hidden />
        <h1 className="title-3">We couldn’t find that plan</h1>
        <p className="body-sm">The link may be mistyped, or the plan was deleted.</p>
        <Link href="/" className="btn btn-secondary">Find places</Link>
      </div>
    );
  }

  if (!plan.items.length) {
    return (
      <div className="empty">
        <MapPinned aria-hidden />
        <h1 className="title-3">{plan.name}</h1>
        <p className="body-sm">None of the places in this plan are available right now.</p>
        <Link href="/" className="btn btn-secondary">Find places</Link>
      </div>
    );
  }

  const urls = routeUrls(plan.items);
  return (
    <section className="plan" style={{ marginTop: "var(--space-3)" }}>
      <div className="plan-head">
        <div>
          <h1 className="plan-title">{plan.name}</h1>
          <p className="plan-sub">
            Shared plan · {plan.items.length} {plan.items.length === 1 ? "stop" : "stops"}
            {plan.destinationName ? ` · ${plan.destinationName}` : ""}
          </p>
        </div>
      </div>
      <ol className="stops">
        {plan.items.map((item, i) => (
          <li key={item.placeId}>
            <div className="stop" style={{ gridTemplateColumns: "32px 56px minmax(0, 1fr)" }}>
              <span className="stop-num" aria-hidden>{i + 1}</span>
              <span className="stop-thumb"><span className={`ph ${item.tone === "neutral" ? "" : `ph-${item.tone}`}`}><CategoryIcon category={item.category} /></span></span>
              <span>
                <span className="stop-name"><Link href={`/${item.destinationSlug}/${item.slug}`}>{item.name}</Link></span>
                <span className="stop-meta">{categoryName(item.category)}</span>
              </span>
            </div>
            {item.note && <p className="stop-note stop-note-text">{item.note}</p>}
          </li>
        ))}
      </ol>
      <CopyPlanButton name={plan.name} destinationSlug={plan.destinationSlug || plan.items[0].destinationSlug} items={plan.items} />
      <div className="route-parts">
        {urls.map((url, i) => (
          <a key={url} className="btn btn-secondary" href={url} target="_blank" rel="noopener noreferrer">
            {routePartLabel(i, urls.length, plan.items.length)}
          </a>
        ))}
      </div>
    </section>
  );
}
