import { TAG_ICONS, isTagIconKey } from "@/lib/tag-icons";

/** A tag's icon at 16px before its label, or nothing. Decorative: the label says it all. */
export function TagIcon({ icon, className = "tag-icon" }: { icon: string | null | undefined; className?: string }) {
  if (!isTagIconKey(icon)) return null;
  const Icon = TAG_ICONS[icon];
  return <Icon aria-hidden focusable={false} className={className} width={16} height={16} />;
}
