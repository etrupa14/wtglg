/**
 * The "why we like it" line of a place on the story-style landing pages: its tip, else the first sentence of its
 * description. A place without either has nothing to say yet, so it doesn't count toward a page's indexability (the
 * job's pages and the live page use the same rule). Pure.
 */
type NoteSource = { tip?: string | null; description?: string | null };

const MAX_LINE = 220;

/** The first sentence of a text, trimmed; long sentences are clipped at a word boundary. */
export function firstSentence(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return "";
  // A full stop, ! or ? followed by a space and a capital, a digit or a quote: the end of a sentence (not "St. Paul" in lowercase text, not "4.5").
  const end = t.search(/[.!?](?=\s+["“'(]?[A-Z0-9])/);
  const sentence = end >= 0 ? t.slice(0, end + 1) : t;
  return sentence.length > MAX_LINE ? `${sentence.slice(0, MAX_LINE - 1).replace(/\s+\S*$/, "")}…` : sentence;
}

/** The line we print under the place name, or null when there is nothing to say. */
export function whyWeLikeIt(place: NoteSource): string | null {
  const tip = place.tip?.replace(/\s+/g, " ").trim();
  if (tip) return tip;
  return firstSentence(place.description ?? "") || null;
}

/** Counts toward the ≥3 places a landing page needs to be indexable. */
export function hasNote(place: NoteSource): boolean {
  return whyWeLikeIt(place) !== null;
}
