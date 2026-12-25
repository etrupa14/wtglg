import Link from "next/link";
import { Search } from "lucide-react";
import { STATUS_LABEL } from "./format";
import { PLACE_STATUSES } from "./schemas";

type Option = { id: string; name: string };

/** Plain GET form: filters live in the URL, work without JavaScript, and are shareable. */
export function PlacesFilters({
  filters,
  destinations,
  categories,
}: {
  filters: { q: string; destination?: string; category?: string; status?: string };
  destinations: Option[];
  categories: Option[];
}) {
  return (
    <form method="get" action="/admin/places" className="admin-card places-filters" role="search" aria-label="Filter places">
      <div className="field places-q">
        <label className="field-label" htmlFor="pf-q">Name</label>
        <input id="pf-q" name="q" type="search" className="input admin-input-sm" defaultValue={filters.q} placeholder="Search by name" />
      </div>
      <div className="field">
        <label className="field-label" htmlFor="pf-destination">Destination</label>
        <select id="pf-destination" name="destination" className="input admin-input-sm" defaultValue={filters.destination ?? ""}>
          <option value="">All</option>
          {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>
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
      <div className="admin-actions places-filter-actions">
        <button type="submit" className="btn btn-ink btn-sm"><Search aria-hidden /> Search</button>
        <Link href="/admin/places" className="btn btn-ghost btn-sm">Clear</Link>
      </div>
    </form>
  );
}
