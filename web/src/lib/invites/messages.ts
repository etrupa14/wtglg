/**
 * Ready-to-send messages for asking a business. Pure (safe for client components). Warm, short, and
 * honest about what we are: a free trip-planning guide, not the business's owner or seller.
 */

export type InviteMessages = { en: string; fil: string; subject: string };

export function inviteMessages({ placeName, link, days }: { placeName: string; link: string; days: number }): InviteMessages {
  return {
    subject: `Can we list ${placeName} on wtggrlg?`,
    en: [
      `Hi ${placeName}! We're wtggrlg, a free trip-planning guide for the Philippines.`,
      `We'd love to recommend you to travellers. Before anything goes live, here's a private preview of your listing:`,
      link,
      `You can approve it, suggest changes, choose which photos we may use (or add your own), or tell us not to list you. It takes about a minute.`,
      `The link works for ${days} days. Salamat!`,
    ].join("\n\n"),
    fil: [
      `Hi ${placeName}! Kami ang wtggrlg, isang libreng trip-planning guide para sa Pilipinas.`,
      `Gusto sana naming i-recommend kayo sa mga traveller. Bago namin i-publish, heto ang private preview ng listing ninyo:`,
      link,
      `Pwede ninyong i-approve, mag-suggest ng changes, piliin kung aling photos ang okay gamitin (o mag-upload ng sarili ninyo), o sabihin kung ayaw ninyong ma-list. Mga isang minuto lang.`,
      `Valid ang link nang ${days} araw. Maraming salamat!`,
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
