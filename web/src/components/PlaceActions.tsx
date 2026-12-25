"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Check, Navigation, Plus } from "lucide-react";
import { addToPlan, isInAnyPlan, usePlans, type PlanItem } from "@/lib/plans/store";
import { directionsUrl } from "@/lib/maps";
import { Toast, type ToastMessage } from "./Toast";

/** Sticky bottom bar on a place page: Navigate (Google Maps) and Add to plan. */
export function PlaceActions({ item, destinationName }: { item: PlanItem; destinationName: string }) {
  const plans = usePlans();
  const inPlan = isInAnyPlan(plans, item);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const clear = useCallback(() => setToast(null), []);

  return (
    <div className="page-bottom-bar">
      <div className="action-bar" style={{ maxWidth: 720, margin: "0 auto", borderRadius: "var(--radius-xl) var(--radius-xl) 0 0" }}>
        <a className="btn btn-secondary" href={directionsUrl(item)} target="_blank" rel="noopener noreferrer">
          <Navigation aria-hidden />
          Navigate
        </a>
        {inPlan ? (
          <Link className="btn btn-plan" href={`/plans/${inPlan.id}`}>
            <Check aria-hidden />
            In your plan
          </Link>
        ) : (
          <button
            type="button"
            className="btn btn-plan"
            onClick={() => {
              const plan = addToPlan(item, destinationName);
              const added = isInAnyPlan([plan], item);
              setToast(
                added
                  ? { text: `Added to ${plan.name}`, href: `/plans/${plan.id}`, linkText: "View plan", key: Date.now() }
                  : { text: `${plan.name} is full (50 stops)`, href: `/plans/${plan.id}`, linkText: "View plan", key: Date.now() },
              );
            }}
          >
            <Plus aria-hidden />
            Add to plan
          </button>
        )}
      </div>
      <Toast message={toast} onDone={clear} />
    </div>
  );
}
