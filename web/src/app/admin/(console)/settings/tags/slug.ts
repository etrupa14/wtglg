/** A tag or group slug from its label: "Pour-over / filter" → "pour-over-filter", "₱ · Budget" → "budget". Set once, never changed. */
export function slugFromLabel(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}
