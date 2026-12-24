import type { Metadata } from "next";
import Link from "next/link";
import { asc, sql } from "drizzle-orm";
import { db } from "@/db";
import { destinations } from "@/db/schema";
import { requireCan } from "@/lib/auth/session";
import { DestinationForm } from "./DestinationForm";

export const metadata: Metadata = { title: "Destinations" };

export default async function DestinationsPage({ searchParams }: PageProps<"/admin/destinations">) {
  await requireCan("destination.manage");
  const { edit } = await searchParams;
  const rows = await db
    .select({
      id: destinations.id,
      slug: destinations.slug,
      name: destinations.name,
      kind: destinations.kind,
      province: destinations.province,
      islandGroup: destinations.islandGroup,
      tagline: destinations.tagline,
      isActive: destinations.isActive,
      sortOrder: destinations.sortOrder,
      lat: sql<number>`ST_Y(${destinations.center})`,
      lng: sql<number>`ST_X(${destinations.center})`,
    })
    .from(destinations)
    .orderBy(asc(destinations.sortOrder), asc(destinations.name));
  const editing = typeof edit === "string" ? rows.find((r) => r.id === edit) : undefined;

  return (
    <>
      <h1 className="admin-h1">Destinations</h1>

      <section className="admin-card" aria-labelledby="form-h">
        <div className="admin-head">
          <h2 className="admin-h2" id="form-h">{editing ? `Edit ${editing.name}` : "New destination"}</h2>
          {editing && <Link href="/admin/destinations" className="admin-link">Cancel</Link>}
        </div>
        <DestinationForm initial={editing} />
      </section>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>Name</th><th>Slug</th><th>Kind</th><th>Province</th><th>Group</th><th>Status</th><th className="num">Order</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id}>
                <td>{d.name}</td>
                <td className="admin-muted">{d.slug}</td>
                <td>{d.kind}</td>
                <td>{d.province}</td>
                <td>{d.islandGroup}</td>
                <td><span className={`badge ${d.isActive ? "badge-active" : "badge-disabled"}`}>{d.isActive ? "active" : "hidden"}</span></td>
                <td className="num">{d.sortOrder}</td>
                <td><Link className="admin-link" href={`/admin/destinations?edit=${d.id}`}>Edit</Link></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="admin-muted">No destinations yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
