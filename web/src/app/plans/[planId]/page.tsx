import { Suspense } from "react";
import type { Metadata } from "next";
import { PlanDetail } from "./PlanDetail";

export const metadata: Metadata = { title: "Plan" };

export default function PlanPage({ params }: PageProps<"/plans/[planId]">) {
  return (
    <div className="wrap" style={{ maxWidth: 720, padding: "var(--space-6) var(--space-4) var(--space-12)" }}>
      <Suspense>
        <PlanDetail params={params} />
      </Suspense>
    </div>
  );
}
