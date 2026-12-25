import Link from "next/link";
import { Flag } from "lucide-react";

/** "Something wrong or missing? Tell us" link for a place page. `place` is the place's public path: "<destination>/<slug>". */
export function SuggestEditLink({ destinationSlug, slug, className = "btn btn-secondary btn-sm" }: { destinationSlug: string; slug: string; className?: string }) {
  const params = new URLSearchParams({ place: `${destinationSlug}/${slug}` });
  return (
    <Link href={`/suggest/edit?${params}`} className={className}>
      <Flag aria-hidden />
      Suggest an edit or report a problem
    </Link>
  );
}
