"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Check, Navigation, Plus } from "lucide-react";
import { addToPlan, isInAnyPlan, usePlans, type PlanItem } from "@/lib/plans/store";
import { directionsUrl } from "@/lib/maps";
import { Toast, type ToastMessage } from "./Toast";

/** Sticky bottom bar on a place page: Navigate (Google Maps) and Save (to My places, one list across cities). */
export function PlaceActions({ item }: { item: PlanItem; /** @deprecated unused since My places spans cities */ destinationName?: string }) {
  const plans = usePlans();
  const inPlan = isInAnyPlan(plans, item);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const clear = useCallback(() => setToast(null), []);

  return (
    <div className="page-bottom-bar">
      <div className="action-bar" style={{ maxWidth: 720, margin: "0 auto", borderRadius: "var(--radius-xl) var(--radius-xl) 0 0" }}>
        <a className="btn btn-secondary sticker" href={directionsUrl(item)} target="_blank" rel="noopener noreferrer">
          <Navigation aria-hidden />
          Navigate
        </a>
        {inPlan ? (
          <Link className="btn btn-plan sticker" href={`/plans/${inPlan.id}`}>
            <Check aria-hidden />
            Saved in {inPlan.name}
          </Link>
        ) : (
          <button
            type="button"
            className="btn btn-plan sticker"
            onClick={() => {
              const plan = addToPlan(item);
              const added = isInAnyPlan([plan], item);
              setToast(
                added
                  ? { text: `Saved to ${plan.name}`, href: `/plans/${plan.id}`, linkText: "View", key: Date.now() }
                  : { text: `${plan.name} is full (50 spots)`, href: `/plans/${plan.id}`, linkText: "View", key: Date.now() },
              );
            }}
          >
            <Plus aria-hidden />
            Save
          </button>
        )}
      </div>
      <Toast message={toast} onDone={clear} />
    </div>
  );
}
