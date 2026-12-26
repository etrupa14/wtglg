import type { ReactNode } from "react";
import Link from "next/link";
import { LogOut, Settings } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { can, canAnywhere } from "@/lib/permissions";
import { reviewCount } from "@/lib/review";
import { signOut } from "../actions";
import { AdminNav } from "./AdminNav";
import { Wordmark } from "@/components/brand/Wordmark";

/** Signed-in frame: re-checks the session on the server for every admin page. */
export async function AdminShell({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  const waiting = await reviewCount(staff);
  const items = [
    { href: "/admin/places", label: "Places", show: canAnywhere(staff, "place.contribute") },
    { href: "/admin/review", label: "Review", show: canAnywhere(staff, "submission.review") || canAnywhere(staff, "photo.approve") || canAnywhere(staff, "place.edit"), count: waiting },
    { href: "/admin/neighbourhoods", label: "Neighbourhoods", show: canAnywhere(staff, "neighbourhood.manage") },
    { href: "/admin/seo", label: "SEO", show: canAnywhere(staff, "place.edit") },
  ].filter((l) => l.show);
  const hasSettings = can(staff, "destination.manage") || can(staff, "category.manage") || can(staff, "staff.manage");

  return (
    <>
      <header className="admin-bar">
        <div className="admin-bar-inner">
          <Link href="/admin/places" className="wordmark"><Wordmark plain /> <span>staff</span></Link>
          <AdminNav items={items} />
          <div className="admin-user">
            <span className="help">{staff.name} · {staff.role}</span>
            {hasSettings && (
              <Link href="/admin/settings" className="admin-icon-btn" aria-label="Settings" title="Settings"><Settings aria-hidden /></Link>
            )}
            <form action={signOut}>
              <button type="submit" className="btn btn-secondary btn-sm" aria-label="Sign out"><LogOut aria-hidden /> <span className="btn-label">Sign out</span></button>
            </form>
          </div>
        </div>
      </header>
      <main className="admin-main">{children}</main>
    </>
  );
}
