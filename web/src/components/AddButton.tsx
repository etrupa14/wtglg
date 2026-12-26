"use client";

import { useCallback, useState } from "react";
import { Check, Plus } from "lucide-react";
import { addToPlan, isInAnyPlan, removeFromPlan, useHydrated, usePlans, type PlanItem } from "@/lib/plans/store";
import { Toast, type ToastMessage } from "./Toast";

/** The "+" on a place photo: saves the place to My places (one list, any city), or takes it out of the list it's in. */
export function AddButton({ item, onPhoto = false }: { item: PlanItem; /** @deprecated unused since My places spans cities */ destinationName?: string; onPhoto?: boolean }) {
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
        aria-label={inPlan ? `Remove ${item.name} from ${inPlan.name}` : `Save ${item.name} to My places`}
        onClick={() => {
          if (inPlan) {
            removeFromPlan(inPlan.id, item);
            setToast({ text: `Removed from ${inPlan.name}`, key: Date.now() });
          } else {
            const plan = addToPlan(item);
            const added = isInAnyPlan([plan], item);
            setToast(
              added
                ? { text: `Saved to ${plan.name}`, href: `/plans/${plan.id}`, linkText: "View", key: Date.now() }
                : { text: `${plan.name} is full (50 spots)`, href: `/plans/${plan.id}`, linkText: "View", key: Date.now() },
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
