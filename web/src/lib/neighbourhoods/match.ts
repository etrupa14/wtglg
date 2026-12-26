/**
 * Matching free text ("kap", "Kapitolyo ", "Barangay Buting") to a city's neighbourhoods by name or alias.
 * Pure, so the suggest form, imports, the place service and tests share it.
 */

export type NeighbourhoodRef = { id: string; name: string; slug: string; aliases: readonly string[] };

/** Lowercase, accents and punctuation removed, "barangay"/"brgy." dropped: "Brgy. Buting" and "buting" compare equal. */
export function foldNeighbourhood(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((w) => w && !["barangay", "brgy", "bgy", "brgy."].includes(w))
    .join(" ");
}

/** The neighbourhood whose name or an alias equals the text (folded), or null. Exact only: no guessing. */
export function matchNeighbourhood<T extends NeighbourhoodRef>(list: readonly T[], text: string | null | undefined): T | null {
  const wanted = foldNeighbourhood(text ?? "");
  if (!wanted) return null;
  return list.find((n) => foldNeighbourhood(n.name) === wanted || n.aliases.some((a) => foldNeighbourhood(a) === wanted)) ?? null;
}

/** Aliases as typed in a form ("Kap, Kapi"): trimmed, de-duplicated (folded), never the name itself, at most 20. */
export function cleanAliases(raw: string | readonly string[], name: string): string[] {
  const items = (typeof raw === "string" ? raw.split(",") : raw).map((a) => a.trim().replace(/\s+/g, " ")).filter(Boolean);
  const seen = new Set([foldNeighbourhood(name)]);
  const out: string[] = [];
  for (const a of items) {
    const key = foldNeighbourhood(a);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(a.slice(0, 60));
  }
  return out.slice(0, 20);
}
