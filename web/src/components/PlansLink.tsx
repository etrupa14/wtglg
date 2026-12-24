"use client";

import Link from "next/link";
import { Map } from "lucide-react";
import { usePlans } from "@/lib/plans/store";

export function PlansLink() {
  const count = usePlans().length;
  return (
    <Link href="/plans" className="btn btn-sm btn-ghost">
      <Map aria-hidden />
      My plans
      {count > 0 && <span className="count-dot" aria-label={`${count} plans`}>{count}</span>}
    </Link>
  );
}
