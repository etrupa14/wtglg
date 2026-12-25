import type { Metadata } from "next";
import { MyPlans } from "./MyPlans";

export const metadata: Metadata = { title: "My plans" };

export default function PlansPage() {
  return (
    <div className="wrap" style={{ maxWidth: 720, paddingBottom: "var(--space-12)" }}>
      <header className="page-head" style={{ paddingTop: "var(--space-8)" }}>
        <h1 className="title-1">My plans</h1>
        <p className="page-sub">Saved in this browser and backed up to our server. No account needed.</p>
      </header>
      <MyPlans />
    </div>
  );
}
