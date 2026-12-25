"use client";

import { useCallback, useState } from "react";
import { Check, Plus } from "lucide-react";
import { addToPlan, isInAnyPlan, removeFromPlan, useHydrated, usePlans, type PlanItem } from "@/lib/plans/store";
import { Toast, type ToastMessage } from "./Toast";

/** The "+" on a place photo: adds the place to the plan for its destination, or takes it out. */
export function AddButton({ item, destinationName, onPhoto = false }: { item: PlanItem; destinationName: string; onPhoto?: boolean }) {
  const inPlan = isInAnyPlan(usePlans(), item);
  // The server-rendered button exists before React attaches its handler: a click in that gap would be lost silently.
  const hydrated = useHydrated();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const clear = useCallback(() => setToast(null), []);

  return (
    <>
      <button
        type="button"
        className={onPhoto ? "add on-photo" : "add"}
        disabled={!hydrated}
        aria-pressed={!!inPlan}
        aria-label={inPlan ? `Remove ${item.name} from ${inPlan.name}` : `Add ${item.name} to your plan`}
        onClick={() => {
          if (inPlan) {
            removeFromPlan(inPlan.id, item);
            setToast({ text: `Removed from ${inPlan.name}`, key: Date.now() });
          } else {
            const plan = addToPlan(item, destinationName);
            const added = isInAnyPlan([plan], item);
            setToast(
              added
                ? { text: `Added to ${plan.name}`, href: `/plans/${plan.id}`, linkText: "View plan", key: Date.now() }
                : { text: `${plan.name} is full (50 stops)`, href: `/plans/${plan.id}`, linkText: "View plan", key: Date.now() },
            );
          }
        }}
      >
        {inPlan ? <Check aria-hidden /> : <Plus aria-hidden />}
      </button>
      <Toast message={toast} onDone={clear} />
    </>
  );
}
