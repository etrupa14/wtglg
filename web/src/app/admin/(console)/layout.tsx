import { Suspense } from "react";
import { AdminShell } from "../_components/AdminShell";

// Everything under here depends on the session cookie, so it renders per request behind Suspense.
export default function ConsoleLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<div className="admin-loading" aria-busy="true">Loading…</div>}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
