"use client";

import Link from "next/link";
import { ChevronRight, Route } from "lucide-react";
import { PoseWtg } from "@/components/brand/Poses";
import { useHydrated, usePlans, useSyncStatus } from "@/lib/plans/store";
import { SyncNote } from "./SyncNote";
import "@/styles/plans.css";

export function MyPlans() {
  const hydrated = useHydrated();
  const plans = usePlans();
  const { ready } = useSyncStatus();
  if (!hydrated) return null;

  if (!plans.length) {
    // The server may still hold this visitor's plans (localStorage cleared): wait for the first sync before saying "none".
    if (!ready) return <p role="status" className="body-sm" style={{ color: "var(--ink-muted)" }}>Loading your plans…</p>;
    return (
      <>
        <SyncNote />
        <div className="empty">
          <PoseWtg height={120} />
          <h2 className="title-3">Nothing saved yet</h2>
          <p className="body-sm">Tap + on any place and it lands in My places. Any city, one list.</p>
          <Link href="/" className="btn btn-primary">Find places</Link>
        </div>
      </>
    );
  }

  return (
    <>
      <SyncNote />
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
        {plans.map((plan) => (
          <li key={plan.id}>
            <Link href={`/plans/${plan.id}`} className="plan-card">
              <span className="plan-card-num"><Route aria-hidden /></span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="body-strong" style={{ display: "block" }}>{plan.name}</span>
                <span className="body-sm" style={{ color: "var(--ink-muted)" }}>
                  {plan.items.length} {plan.items.length === 1 ? "stop" : "stops"}
                  {plan.items.length > 0 && ` · ${plan.items.slice(0, 3).map((i) => i.name).join(", ")}${plan.items.length > 3 ? "…" : ""}`}
                </span>
              </span>
              <ChevronRight aria-hidden style={{ color: "var(--ink-muted)" }} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
