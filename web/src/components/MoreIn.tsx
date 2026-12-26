import Link from "next/link";

export type MoreInItem = { href: string; label: string; count: number };

/** "More in Pasig" / "More around Buting": a magazine-style section head over chip links with counts. Shared by city and landing pages. */
export function MoreIn({ title, items, id }: { title: string; items: MoreInItem[]; id: string }) {
  if (!items.length) return null;
  return (
    <section className="landing-related" aria-labelledby={id}>
      <h2 id={id} className="section-label">{title}</h2>
      <ul className="chips">
        {items.map((r) => (
          <li key={r.href}>
            <Link href={r.href} className="filter">{r.label} <span className="chip-count">{r.count}</span></Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
