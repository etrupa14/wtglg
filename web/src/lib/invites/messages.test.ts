import { describe, expect, it } from "vitest";
import { inviteMessages } from "./messages";

describe("inviteMessages", () => {
  const link = "https://wtggrlg.com/preview/abc";

  it("is English only: a subject and one body, no Filipino version", () => {
    for (const kind of ["ask_first", "published"] as const) {
      const m = inviteMessages({ kind, placeName: "Yohannes Cafe", link, days: 30, area: "Buting" });
      expect(Object.keys(m).sort()).toEqual(["body", "subject"]);
      expect(m.body).not.toMatch(/\bpo\b|Kami|Maraming|dito sa|araw/);
    }
  });

  it("Ask first (the default) keeps its text: names the area, the link and the expiry", () => {
    const m = inviteMessages({ placeName: "Yohannes Cafe", link, days: 30, area: "Buting" });
    expect(m).toEqual(inviteMessages({ kind: "ask_first", placeName: "Yohannes Cafe", link, days: 30, area: "Buting" }));
    expect(m.subject).toBe("Can we point people to Yohannes Cafe?");
    expect(m.body).toBe(
      [
        "Hi Yohannes Cafe! We're wtggrlg, just a few of us keeping a list of good spots around Buting. We really like your place and want to point people your way.",
        `Here's a private preview of how it'd look (nothing's public yet): ${link}`,
        "You can approve it, fix anything, pick which photos we can use (or send your own), or tell us you'd rather not be on it. Totally fine either way. Takes about a minute; the link works for 30 days.",
        "Salamat!",
      ].join("\n\n"),
    );
  });

  it("Already published says it's up and what they can do, word for word", () => {
    const m = inviteMessages({ kind: "published", placeName: "Yohannes Cafe", link, days: 30, area: "Buting" });
    expect(m.subject).toBe("We've added Yohannes Cafe to our list");
    expect(m.body).toBe(
      "Hi Yohannes Cafe! We're wtggrlg — just a few of us keeping a list of good spots around Buting. We really like your place, so we've added it: https://wtggrlg.com/preview/abc\n\n" +
        "Have a look. You can fix anything that's off, pick which photos we can use (or send your own) — or ask us to take it down. Totally fine either way, no questions asked. The link works for 30 days.\n\n" +
        "Salamat!",
    );
    expect(m.body).not.toContain("nothing's public");
  });

  it("never goes country-wide, and works without an area", () => {
    for (const kind of ["ask_first", "published"] as const) {
      const m = inviteMessages({ kind, placeName: "X", link, days: 30 });
      expect(m.body).toContain("good spots around here");
      for (const text of [m.subject, m.body]) expect(text).not.toMatch(/Philippines|Pilipinas|traveller/i);
    }
  });
});
