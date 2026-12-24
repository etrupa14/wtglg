"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronUp, Copy, MapPinned, Route, Trash2, X } from "lucide-react";
import { deletePlan, moveItem, removeFromPlan, renamePlan, shareUrl, useHydrated, usePlans } from "@/lib/plans/store";
import { distanceKm, formatDistance, routeUrls } from "@/lib/maps";
import { CategoryIcon } from "@/components/CategoryIcon";
import { categoryName } from "@/lib/categories";

export function PlanDetail({ params }: { params: Promise<{ planId: string }> }) {
  const { planId } = use(params);
  const router = useRouter();
  const hydrated = useHydrated();
  const plan = usePlans().find((p) => p.id === planId);
  const [copied, setCopied] = useState(false);

  if (!hydrated) return null;
  if (!plan) {
    return (
      <div className="empty">
        <MapPinned aria-hidden />
        <h1 className="title-3">Plan not found</h1>
        <p className="body-sm">Plans are saved on the device they were made on.</p>
        <Link href="/plans" className="btn btn-secondary">My plans</Link>
      </div>
    );
  }

  const urls = routeUrls(plan.items);

  return (
    <>
      <Link href="/plans" className="back-link"><ArrowLeft aria-hidden />My plans</Link>
      <section className="plan" style={{ marginTop: "var(--space-3)" }}>
        <div className="plan-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <label className="live" htmlFor="plan-name">Plan name</label>
            <input
              id="plan-name"
              className="plan-title-input"
              defaultValue={plan.name}
              key={plan.name}
              onBlur={(e) => renamePlan(plan.id, e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
            <p className="plan-sub">
              {plan.items.length} {plan.items.length === 1 ? "stop" : "stops"}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Copy share link"
            title="Copy share link"
            onClick={async () => {
              await navigator.clipboard.writeText(shareUrl(plan, window.location.origin));
              setCopied(true);
              setTimeout(() => setCopied(false), 2500);
            }}
          >
            <Copy aria-hidden />
          </button>
        </div>
        <p role="status" className="body-sm" style={{ margin: 0, color: "var(--violet)", minHeight: copied ? undefined : 0 }}>
          {copied ? "Share link copied. Anyone with it can view and copy this plan." : ""}
        </p>

        {plan.items.length === 0 ? (
          <div className="empty" style={{ padding: "var(--space-6) 0" }}>
            <p className="body-sm">This plan is empty. Add places with the heart or “Add to plan”.</p>
            <Link href={`/${plan.destinationSlug}`} className="btn btn-sm btn-secondary">Browse places</Link>
          </div>
        ) : (
          <ol className="stops">
            {plan.items.map((item, i) => {
              const next = plan.items[i + 1];
              return (
                <li key={item.placeId}>
                  <div className="stop">
                    <span className="stop-num" aria-hidden>{i + 1}</span>
                    <span className="stop-thumb">
                      <span className={`ph ${item.tone === "neutral" ? "" : `ph-${item.tone}`}`}><CategoryIcon category={item.category} /></span>
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="stop-name"><Link href={`/${item.destinationSlug}/${item.slug}`}>{item.name}</Link></span>
                      <span className="stop-meta">{categoryName(item.category)}</span>
                    </span>
                    <span className="stop-tools">
                      <button type="button" className="icon-btn" aria-label={`Move ${item.name} up`} disabled={i === 0} onClick={() => moveItem(plan.id, i, -1)}><ChevronUp aria-hidden /></button>
                      <button type="button" className="icon-btn" aria-label={`Move ${item.name} down`} disabled={i === plan.items.length - 1} onClick={() => moveItem(plan.id, i, 1)}><ChevronDown aria-hidden /></button>
                      <button type="button" className="icon-btn" aria-label={`Remove ${item.name}`} onClick={() => removeFromPlan(plan.id, item.placeId)}><X aria-hidden /></button>
                    </span>
                  </div>
                  {next && (
                    <div className="leg">
                      <Route aria-hidden />
                      {formatDistance(distanceKm(item, next))} in a straight line
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {urls.length > 0 && (
          <div className="route-parts">
            {urls.map((url, i) => (
              <a key={url} className="btn btn-primary" href={url} target="_blank" rel="noopener noreferrer">
                <Route aria-hidden />
                {urls.length === 1 ? (plan.items.length === 1 ? "Navigate in Google Maps" : "Open route in Google Maps") : `Open route part ${i + 1} of ${urls.length}`}
              </a>
            ))}
          </div>
        )}
      </section>

      <div style={{ display: "flex", justifyContent: "center", marginTop: "var(--space-6)" }}>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          style={{ color: "var(--danger)" }}
          onClick={() => {
            deletePlan(plan.id);
            router.push("/plans");
          }}
        >
          <Trash2 aria-hidden />
          Delete plan
        </button>
      </div>
    </>
  );
}
