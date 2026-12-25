import { BadgeCheck } from "lucide-react";
import type { PlaceLabel } from "@/lib/types";
import { shortTagLabel } from "@/lib/places/tag-rules";

/** The pick-one tag (Price) of a place, shown next to its category: "Café · ₱₱". */
export function PriceMark({ labels }: { labels: PlaceLabel[] }) {
  const price = labels.find((l) => l.single);
  if (!price) return null;
  return (
    <>
      {" · "}
      <abbr className="place-price" title={price.label}>
        {shortTagLabel(price.label)}
      </abbr>
    </>
  );
}

/** A place's tags under their group headings (Good for, Vibe, ...). Pick-one tags are left to PriceMark. */
export function PlaceTags({ labels }: { labels: PlaceLabel[] }) {
  const groups: { slug: string; label: string; tags: PlaceLabel[] }[] = [];
  for (const l of labels) {
    if (l.single) continue;
    const g = groups.find((x) => x.slug === l.groupSlug);
    if (g) g.tags.push(l);
    else groups.push({ slug: l.groupSlug, label: l.group, tags: [l] });
  }
  if (!groups.length) return null;
  return (
    <dl className="place-tags" aria-label="Tags">
      {groups.map((g) => (
        <div key={g.slug} className="place-tag-row">
          <dt>{g.label}</dt>
          <dd>
            <ul className="place-labels">
              {g.tags.map((t) => (
                <li key={t.slug} className="place-label">
                  {t.label}
                </li>
              ))}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** "Author verified": staff have been there and checked the details. First of the highlights, under the title. */
export function VerifiedBadge({ at }: { at: string }) {
  const when = new Date(at).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "Asia/Manila" });
  return (
    <div className="verified-badge">
      <BadgeCheck aria-hidden />
      <span>
        <strong>Author verified</strong>
        <span className="verified-when">Visited and checked on {when}</span>
      </span>
    </div>
  );
}
