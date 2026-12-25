import Link from "next/link";
import { Search } from "lucide-react";
import { STATUS_LABEL } from "./format";
import { PLACE_STATUSES } from "./schemas";

type Option = { id: string; name: string };

/** Plain GET form: filters live in the URL, work without JavaScript, and are shareable. Search and city up front; the rest behind "Filters". */
export function PlacesFilters({
  filters,
  cities,
  categories,
}: {
  filters: { q: string; destination?: string; category?: string; status?: string };
  cities: Option[];
  categories: Option[];
}) {
  const extraActive = Boolean(filters.category || filters.status);
  return (
    <form method="get" action="/admin/places" className="as-filters" role="search" aria-label="Find places">
      <div className="as-filters-main">
        <div className="field as-grow">
          <label className="field-label" htmlFor="pf-q">Search</label>
          <input id="pf-q" name="q" type="search" className="input admin-input-sm" defaultValue={filters.q} placeholder="Search by name" />
        </div>
        {cities.length > 1 && (
          <div className="field">
            <label className="field-label" htmlFor="pf-destination">City</label>
            <select id="pf-destination" name="destination" className="input admin-input-sm" defaultValue={filters.destination ?? ""}>
              <option value="">All</option>
              {cities.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
        )}
        <button type="submit" className="btn btn-ink btn-sm"><Search aria-hidden /> Search</button>
      </div>
      <details className="as-more" open={extraActive}>
        <summary>Filters{extraActive ? " (on)" : ""}</summary>
        <div className="as-more-body">
          <div className="field">
            <label className="field-label" htmlFor="pf-category">Category</label>
            <select id="pf-category" name="category" className="input admin-input-sm" defaultValue={filters.category ?? ""}>
              <option value="">All</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="pf-status">Status</label>
            <select id="pf-status" name="status" className="input admin-input-sm" defaultValue={filters.status ?? ""}>
              <option value="">Any</option>
              {PLACE_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
        </div>
      </details>
      {(filters.q || filters.destination || extraActive) && <Link href="/admin/places" className="admin-link">Clear filters</Link>}
    </form>
  );
}
