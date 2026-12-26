"use client";

import { useRouter } from "next/navigation";
import { startPageTransition } from "@/components/PageTransition";
import { Plus } from "lucide-react";
import { createPlan, type PlanItem } from "@/lib/plans/store";

export function CopyPlanButton({ name, destinationSlug, items }: { name: string; destinationSlug: string; items: PlanItem[] }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className="btn btn-plan"
      onClick={() => {
        const plan = createPlan(name, destinationSlug, items);
        startPageTransition(`/plans/${plan.id}`);
        router.push(`/plans/${plan.id}`);
      }}
    >
      <Plus aria-hidden />
      Save to my plans
    </button>
  );
}
