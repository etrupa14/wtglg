import type { Metadata } from "next";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { destinations } from "@/db/schema";
import { requireCanAnywhere } from "@/lib/auth/session";
import { listNeighbourhoods } from "@/lib/neighbourhoods";
import { can } from "@/lib/permissions";
import { AddNeighbourhoodForm, EditNeighbourhoodForm } from "./NeighbourhoodForms";

export const metadata: Metadata = { title: "Neighbourhoods" };

/**
 * A city's neighbourhoods: what locals call its parts (Buting, Kapitolyo), shown as "Buting, Pasig" on places and
 * each with its own page once it has 3 places. Add, rename, set other names (aliases) and merge duplicates.
 */
export default async function NeighbourhoodsPage({ searchParams }: PageProps<"/admin/neighbourhoods">) {
  const staff = await requireCanAnywhere("neighbourhood.manage");
  const { city, edit } = await searchParams;
  const cities = (await db.select({ id: destinations.id, slug: destinations.slug, name: destinations.name }).from(destinations).orderBy(asc(destinations.name)))
    .filter((d) => can(staff, "neighbourhood.manage", { destinationId: d.id }));
  const current = cities.find((d) => d.slug === city) ?? cities[0];
  const rows = current ? await listNeighbourhoods(db, current.id) : [];
  const editing = typeof edit === "string" ? rows.find((r) => r.id === edit) : undefined;

  return (
    <>
      <h1 className="admin-h1">Neighbourhoods</h1>
      <p className="help">What locals call part of a city, like Buting in Pasig. Not an address: the address field stays for that.</p>

      {cities.length > 1 && (
        <nav className="admin-tabs" aria-label="City">
          {cities.map((d) => (
            <Link key={d.id} href={`/admin/neighbourhoods?city=${d.slug}`} className="filter" aria-current={d.id === current?.id ? "true" : undefined}>{d.name}</Link>
          ))}
        </nav>
      )}

      {current && (
        <section className="admin-card" aria-labelledby="hood-form">
          <div className="admin-head">
            <h2 className="admin-h2" id="hood-form">{editing ? `Edit ${editing.name}` : `New neighbourhood in ${current.name}`}</h2>
            {editing && <Link href={`/admin/neighbourhoods?city=${current.slug}`} className="admin-link">Cancel</Link>}
          </div>
          {editing ? (
            <EditNeighbourhoodForm row={editing} others={rows.filter((r) => r.id !== editing.id)} />
          ) : (
            <AddNeighbourhoodForm destinationId={current.id} />
          )}
        </section>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th>Name</th><th>Also known as</th><th>Page</th><th className="num">Places</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((n) => (
              <tr key={n.id}>
                <td>{n.name}</td>
                <td className="admin-muted">{n.aliases.join(", ") || "None"}</td>
                <td className="admin-muted">/{current!.slug}/{n.slug}</td>
                <td className="num">{n.placeCount}</td>
                <td><Link className="admin-link" href={`/admin/neighbourhoods?city=${current!.slug}&edit=${n.id}`}>Edit</Link></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="admin-muted">No neighbourhoods in {current?.name ?? "this city"} yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
