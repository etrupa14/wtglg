import Link from "next/link";
import { BadgeCheck, Store } from "lucide-react";
import type { PlaceLabel } from "@/lib/types";
import { shortTagLabel } from "@/lib/places/tag-rules";
import { TagIcon } from "./TagIcon";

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

/**
 * A place's tags under their group headings (Good for, Vibe, ...). Pick-one tags are left to PriceMark.
 * `links`: tag slug -> the page with more like it ("Espresso bar" -> /pasig/coffee).
 */
export function PlaceTags({ labels, links = {} }: { labels: PlaceLabel[]; links?: Record<string, string> }) {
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
                <li key={t.slug} className={links[t.slug] ? undefined : "place-label"}>
                  {links[t.slug] ? (
                    <Link href={links[t.slug]} className="place-label place-label-link">
                      <TagIcon icon={t.icon} />
                      {t.label}
                    </Link>
                  ) : (
                    <>
                      <TagIcon icon={t.icon} />
                      {t.label}
                    </>
                  )}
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

/** One line on what "Owner verified" means: the tooltip on cards and the explainer on the place page. */
export const OWNER_VERIFIED_HINT = "The owner checked this page themselves.";

/**
 * "Owner verified": the business approved this page through its private preview link. A store, not a check mark, and
 * blue, not green, so it never reads as the staff "Author verified" badge.
 */
export function OwnerVerifiedBadge({ at }: { at: string }) {
  const when = new Date(at).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "Asia/Manila" });
  return (
    <div className="owner-badge">
      <Store aria-hidden />
      <span>
        <strong>Owner verified</strong>
        <span className="verified-when">
          {OWNER_VERIFIED_HINT} <time dateTime={at}>{when}</time>
        </span>
      </span>
    </div>
  );
}
