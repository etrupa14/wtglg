/**
 * Ready-to-send messages for a business, in the wtggrlg voice (see the wtggrlg-voice skill's reference message): a
 * neighbour dropping by, not a company pitching. Who we are (a few people keeping a list of good spots around the
 * place's area), why (we like the place), what they can do, and that no is fine. English only.
 * Pure (safe for client components).
 */

/**
 * The two scenarios of an invite (`business_invites.kind`):
 * - "ask_first": the place isn't public yet; the business previews it privately and decides.
 * - "published": the place is already live; the message says so and what they can do about it.
 */
export const INVITE_KINDS = ["ask_first", "published"] as const;
export type InviteKind = (typeof INVITE_KINDS)[number];
export const INVITE_KIND_LABEL: Record<InviteKind, string> = { ask_first: "Ask first", published: "Already published" };

export type InviteMessages = { subject: string; body: string };

/**
 * `area` is the place's neighbourhood, else its city ("Buting", "Pasig"); without one the message just says
 * "around here". Never the whole country.
 */
export function inviteMessages({ kind = "ask_first", placeName, link, days, area }: { kind?: InviteKind; placeName: string; link: string; days: number; area?: string }): InviteMessages {
  const where = area?.trim() || "here";
  if (kind === "published") {
    return {
      subject: `We've added ${placeName} to our list`,
      body: [
        `Hi ${placeName}! We're wtggrlg — just a few of us keeping a list of good spots around ${where}. We really like your place, so we've added it: ${link}`,
        `Have a look. You can fix anything that's off, pick which photos we can use (or send your own) — or ask us to take it down. Totally fine either way, no questions asked. The link works for ${days} days.`,
        `Salamat!`,
      ].join("\n\n"),
    };
  }
  return {
    subject: `Can we point people to ${placeName}?`,
    body: [
      `Hi ${placeName}! We're wtggrlg, just a few of us keeping a list of good spots around ${where}. We really like your place and want to point people your way.`,
      `Here's a private preview of how it'd look (nothing's public yet): ${link}`,
      `You can approve it, fix anything, pick which photos we can use (or send your own), or tell us you'd rather not be on it. Totally fine either way. Takes about a minute; the link works for ${days} days.`,
      `Salamat!`,
    ].join("\n\n"),
  };
}

/** Quick-open links for sending the message. Each is null when we don't know the business's handle. */
export function contactLinks(input: { facebook?: string | null; instagram?: string | null; subject: string; body: string }) {
  return {
    messenger: messengerUrl(input.facebook),
    instagram: input.instagram ? `https://ig.me/m/${encodeURIComponent(input.instagram)}` : null,
    email: `mailto:?${new URLSearchParams({ subject: input.subject, body: input.body }).toString().replace(/\+/g, "%20")}`,
  };
}

/**
 * m.me link from a normalised Facebook identifier ("facebook.com/<page>", "facebook.com/profile.php?id=N",
 * "facebook.com/pages/N"); null when there is none.
 */
export function messengerUrl(facebook: string | null | undefined): string | null {
  if (!facebook) return null;
  const id = /profile\.php\?id=(\d+)/.exec(facebook)?.[1] ?? /facebook\.com\/pages\/(\d+)/.exec(facebook)?.[1];
  if (id) return `https://m.me/${id}`;
  const page = /^facebook\.com\/([^/?#]+)$/.exec(facebook)?.[1];
  return page ? `https://m.me/${encodeURIComponent(page)}` : null;
}
