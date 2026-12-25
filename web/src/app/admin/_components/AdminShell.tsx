import type { ReactNode } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { can, canAnywhere } from "@/lib/permissions";
import { signOut } from "../actions";

/** Signed-in frame: re-checks the session on the server for every admin page. */
export async function AdminShell({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  const links = [
    { href: "/admin/queue", label: "Queue", show: canAnywhere(staff, "submission.review") },
    { href: "/admin/photos", label: "Photos", show: canAnywhere(staff, "photo.approve") },
    { href: "/admin/imports", label: "Imports", show: canAnywhere(staff, "import.create") },
    { href: "/admin/places", label: "Places", show: canAnywhere(staff, "place.edit") },
    { href: "/admin/destinations", label: "Destinations", show: can(staff, "destination.manage") },
    { href: "/admin/categories", label: "Categories", show: can(staff, "category.manage") },
    { href: "/admin/staff", label: "Staff", show: can(staff, "staff.manage") },
  ].filter((l) => l.show);

  return (
    <>
      <header className="admin-bar">
        <div className="admin-bar-inner">
          <Link href="/admin" className="wordmark">wtggrlg <span>staff</span></Link>
          <nav aria-label="Staff" className="admin-nav">
            {links.map((l) => (
              <Link key={l.href} href={l.href}>{l.label}</Link>
            ))}
          </nav>
          <div className="admin-user">
            <span className="help">{staff.name} · {staff.role}</span>
            <form action={signOut}>
              <button type="submit" className="btn btn-secondary btn-sm"><LogOut aria-hidden /> Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="admin-main">{children}</main>
    </>
  );
}
