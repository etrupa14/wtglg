import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const staff = await requireStaff();
  const links = [
    { href: "/admin/destinations", label: "Destinations", help: "Cities and areas places belong to.", show: can(staff, "destination.manage") },
    { href: "/admin/categories", label: "Categories", help: "Kinds of places, like food spots or courts.", show: can(staff, "category.manage") },
    { href: "/admin/settings/tags", label: "Tags", help: "Who a place is for, its vibe, and the details per category.", show: can(staff, "category.manage") },
    { href: "/admin/staff", label: "Staff", help: "Invite people and change their access.", show: can(staff, "staff.manage") },
  ].filter((l) => l.show);
  if (links.length === 0) notFound();

  return (
    <>
      <h1 className="admin-h1">Settings</h1>
      <ul className="as-settings">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href}><strong>{l.label}</strong><span className="help">{l.help}</span></Link>
          </li>
        ))}
      </ul>
    </>
  );
}
