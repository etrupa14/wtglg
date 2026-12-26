import type { Metadata } from "next";
import Link from "next/link";
import { ImageOff, Plus } from "lucide-react";
import { requireCanAnywhere } from "@/lib/auth/session";
import { canAnywhere } from "@/lib/permissions";
import { PlacesFilters } from "./PlacesFilters";
import { PAGE_SIZE, allCategories, destinationsWithPlaces, editableDestinations, listPlaceRows } from "./queries";
import { listFilterSchema } from "./schemas";
import { StatusBadge } from "./StatusBadge";
import { ScoreChip } from "../../_components/ScoreChip";
import "@/styles/admin-places.css";

export const metadata: Metadata = { title: "Places" };

export default async function PlacesPage({ searchParams }: PageProps<"/admin/places">) {
  const staff = await requireCanAnywhere("place.contribute");
  const editor = canAnywhere(staff, "place.edit");
  const params = await searchParams;
  const filters = listFilterSchema.parse({
    q: first(params.q),
    destination: first(params.destination) || undefined,
    category: first(params.category) || undefined,
    status: first(params.status) || undefined,
    page: first(params.page),
  });
  const [destinations, categories] = await Promise.all([editableDestinations(staff), allCategories()]);
  const { rows, total } = await listPlaceRows(filters, destinations.map((d) => d.id), staff);
  // The city filter only earns its place once places exist in more than one city.
  const withPlaces = new Set(await destinationsWithPlaces(destinations.map((d) => d.id)));
  const cities = withPlaces.size > 1 ? destinations.filter((d) => withPlaces.has(d.id)) : [];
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
        <h1 className="admin-h1">{editor ? "Places" : "Your places"}</h1>
        <Link href="/admin/places/new" className="btn btn-primary"><Plus aria-hidden /> Add place</Link>
      </div>

      <PlacesFilters filters={filters} cities={cities} categories={categories} />

      <p className="help" role="status">{total === 0 ? "No places" : `${total} ${total === 1 ? "place" : "places"}`}</p>

      {rows.length === 0 ? (
        <div className="as-empty places-empty">
          <p className="admin-h2">{filtered ? "No places match." : "No places yet."}</p>
          <p className="help">{filtered ? "Try a shorter name or clear a filter." : "Paste a Facebook page link to add the first one."}</p>
          <div className="admin-actions">
            {filtered && <Link href="/admin/places" className="btn btn-secondary btn-sm">Clear filters</Link>}
            {!filtered && <Link href="/admin/places/new" className="btn btn-primary btn-sm">Add place</Link>}
          </div>
        </div>
      ) : (
        <ul className="as-list">
          {rows.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/places/${p.destinationSlug}/${p.slug}`} className="as-place-row">
                {p.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element -- tiny admin thumbnail from the photo CDN
                  <img src={p.cover} alt="" width={48} height={48} loading="lazy" className="places-thumb" />
                ) : (
                  <span className="places-thumb places-thumb-empty" title="No approved photo"><ImageOff aria-hidden /><span className="sr-only">No approved photo</span></span>
                )}
                <span className="as-place-text">
                  <span className="as-row-name">{p.name}</span>
                  <span className="as-row-meta">{p.destinationName}</span>
                </span>
                {editor && <ScoreChip score={p.seoScore} />}
                <StatusBadge status={p.status} />
              </Link>
            </li>
          ))}
        </ul>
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
