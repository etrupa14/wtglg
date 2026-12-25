import type { Metadata } from "next";
import Link from "next/link";
import { ImageOff, Plus } from "lucide-react";
import { requireCanAnywhere } from "@/lib/auth/session";
import { formatDate } from "./format";
import { PlacesFilters } from "./PlacesFilters";
import { PAGE_SIZE, allCategories, editableDestinations, listPlaceRows } from "./queries";
import { listFilterSchema } from "./schemas";
import { StatusBadge } from "./StatusBadge";
import "@/styles/admin-places.css";

export const metadata: Metadata = { title: "Places" };

export default async function PlacesPage({ searchParams }: PageProps<"/admin/places">) {
  const staff = await requireCanAnywhere("place.edit");
  const params = await searchParams;
  const filters = listFilterSchema.parse({
    q: first(params.q),
    destination: first(params.destination) || undefined,
    category: first(params.category) || undefined,
    status: first(params.status) || undefined,
    page: first(params.page),
  });
  const [destinations, categories] = await Promise.all([editableDestinations(staff), allCategories()]);
  const { rows, total } = await listPlaceRows(filters, destinations.map((d) => d.id));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = Boolean(filters.q || filters.destination || filters.category || filters.status);

  const href = (page: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: filters.q, destination: filters.destination, category: filters.category, status: filters.status })) if (v) sp.set(k, v);
    if (page > 1) sp.set("page", String(page));
    const qs = sp.toString();
    return `/admin/places${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <div className="admin-head">
        <h1 className="admin-h1">Places</h1>
        <Link href="/admin/places/new" className="btn btn-primary btn-sm"><Plus aria-hidden /> New place</Link>
      </div>

      <PlacesFilters filters={filters} destinations={destinations} categories={categories} />

      <p className="help" role="status">
        {total === 0 ? "No places" : `${total} ${total === 1 ? "place" : "places"}`}
        {filters.status ? "" : " (merged places are hidden unless you filter for them)"}
      </p>

      {rows.length === 0 ? (
        <div className="admin-card places-empty">
          <p className="admin-h2">{filtered ? "No places match these filters." : "No places yet."}</p>
          <p className="help">{filtered ? "Try a shorter name or clear a filter." : "Add the first one to get started."}</p>
          <div className="admin-actions">
            {filtered && <Link href="/admin/places" className="btn btn-secondary btn-sm">Clear filters</Link>}
            <Link href="/admin/places/new" className="btn btn-primary btn-sm">New place</Link>
          </div>
        </div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table places-table">
            <caption className="sr-only">Places, newest changes first</caption>
            <thead>
              <tr><th scope="col"><span className="sr-only">Photo</span></th><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Destination</th><th scope="col">Category</th><th scope="col">Updated</th></tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td className="places-thumb-cell">
                    {p.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element -- tiny admin thumbnail from the photo CDN
                      <img src={p.cover} alt="" width={48} height={48} loading="lazy" className="places-thumb" />
                    ) : (
                      <span className="places-thumb places-thumb-empty" title="No approved photo"><ImageOff aria-hidden /><span className="sr-only">No approved photo</span></span>
                    )}
                  </td>
                  <td>
                    <Link className="admin-link" href={`/admin/places/${p.id}`}>{p.name}</Link>
                    {p.area && <div className="admin-muted">{p.area}</div>}
                  </td>
                  <td><StatusBadge status={p.status} /></td>
                  <td>{p.destinationName}</td>
                  <td className="admin-muted">{p.categoryName}</td>
                  <td className="admin-muted">{formatDate(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav className="places-pager" aria-label="Pages">
          {filters.page > 1 ? <Link className="btn btn-secondary btn-sm" href={href(filters.page - 1)}>Previous</Link> : <span />}
          <span className="help">Page {Math.min(filters.page, pages)} of {pages}</span>
          {filters.page < pages ? <Link className="btn btn-secondary btn-sm" href={href(filters.page + 1)}>Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
