import { describe, expect, it } from "vitest";
import {
  extractIdentifiers,
  identifiersFromFields,
  normalizeFacebookUrl,
  normalizeGooglePlaceId,
  normalizeInstagramHandle,
  normalizePhone,
  normalizeThreadsHandle,
  normalizeWebsiteDomain,
} from "./identifiers";

describe("normalizeFacebookUrl", () => {
  it("canonicalises hosts, case and tracking params", () => {
    const expected = "facebook.com/bahaykape";
    for (const url of [
      "https://www.facebook.com/BahayKape/?fbclid=abc&mibextid=1",
      "http://m.facebook.com/bahaykape",
      "https://web.facebook.com/BahayKape/posts/123",
      "facebook.com/bahaykape/",
      "https://fb.com/BahayKape",
    ]) {
      expect(normalizeFacebookUrl(url)).toBe(expected);
    }
  });
  it("keeps profile.php ids and ignores other params", () => {
    expect(normalizeFacebookUrl("https://www.facebook.com/profile.php?id=100012345&ref=x")).toBe("facebook.com/profile.php?id=100012345");
    expect(normalizeFacebookUrl("https://www.facebook.com/profile.php")).toBeNull();
  });
  it("handles legacy /pages/ urls", () => {
    expect(normalizeFacebookUrl("https://www.facebook.com/pages/Some-Cafe/1234567890")).toBe("facebook.com/pages/1234567890");
  });
  it("rejects share links, other hosts and junk", () => {
    expect(normalizeFacebookUrl("https://www.facebook.com/sharer/sharer.php?u=x")).toBeNull();
    expect(normalizeFacebookUrl("https://www.facebook.com/")).toBeNull();
    expect(normalizeFacebookUrl("https://notfacebook.com/x")).toBeNull();
    expect(normalizeFacebookUrl("not a url")).toBeNull();
  });
});

describe("normalizeInstagramHandle", () => {
  it("reads handles and profile URLs", () => {
    expect(normalizeInstagramHandle("@Bahay.Kape")).toBe("bahay.kape");
    expect(normalizeInstagramHandle("bahay_kape")).toBe("bahay_kape");
    expect(normalizeInstagramHandle("https://www.instagram.com/Bahay_Kape/?hl=en")).toBe("bahay_kape");
    expect(normalizeInstagramHandle("instagram.com/bahay_kape")).toBe("bahay_kape");
  });
  it("ignores post, reel and story URLs", () => {
    expect(normalizeInstagramHandle("https://www.instagram.com/p/CxYz123/")).toBeNull();
    expect(normalizeInstagramHandle("https://instagram.com/reel/abc/")).toBeNull();
    expect(normalizeInstagramHandle("https://instagram.com/stories/someone/1")).toBeNull();
  });
  it("rejects invalid handles and foreign URLs", () => {
    expect(normalizeInstagramHandle("has space")).toBeNull();
    expect(normalizeInstagramHandle("https://example.com/foo")).toBeNull();
    expect(normalizeInstagramHandle("")).toBeNull();
  });
});

describe("normalizeThreadsHandle", () => {
  it("reads threads.net and threads.com URLs", () => {
    expect(normalizeThreadsHandle("https://www.threads.net/@Bahay.Kape")).toBe("bahay.kape");
    expect(normalizeThreadsHandle("https://threads.com/@bahay.kape/post/abc")).toBe("bahay.kape");
    expect(normalizeThreadsHandle("@bahay.kape")).toBe("bahay.kape");
  });
  it("rejects URLs without a handle", () => {
    expect(normalizeThreadsHandle("https://www.threads.net/t/abc")).toBeNull();
    expect(normalizeThreadsHandle("https://example.com/@x")).toBeNull();
  });
});

describe("normalizeWebsiteDomain", () => {
  it("returns the bare lowercase host", () => {
    expect(normalizeWebsiteDomain("https://www.BahayKape.ph/menu?x=1")).toBe("bahaykape.ph");
    expect(normalizeWebsiteDomain("bahaykape.ph")).toBe("bahaykape.ph");
  });
  it("ignores social and aggregator domains", () => {
    for (const u of ["https://facebook.com/x", "https://www.instagram.com/x", "https://linktr.ee/x", "https://maps.google.com/?q=x", "https://threads.net/@x"]) {
      expect(normalizeWebsiteDomain(u)).toBeNull();
    }
  });
  it("rejects non-URLs", () => {
    expect(normalizeWebsiteDomain("hello")).toBeNull();
    expect(normalizeWebsiteDomain("two words.com")).toBeNull();
  });
});

describe("normalizePhone", () => {
  it("normalises PH numbers to E.164", () => {
    expect(normalizePhone("0917 123 4567")).toBe("+639171234567");
    expect(normalizePhone("+63 917-123-4567")).toBe("+639171234567");
    expect(normalizePhone("(02) 8123 4567")).toBe("+6328123 4567".replace(" ", ""));
  });
  it("rejects invalid numbers", () => {
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("call me")).toBeNull();
  });
});

describe("normalizeGooglePlaceId", () => {
  it("passes ids through trimmed", () => {
    expect(normalizeGooglePlaceId(" ChIJN1t_tDeuEmsRUsoyG83frY4 ")).toBe("ChIJN1t_tDeuEmsRUsoyG83frY4");
    expect(normalizeGooglePlaceId("short")).toBeNull();
  });
});

describe("identifiersFromFields / extractIdentifiers", () => {
  it("builds identifiers from form fields and dedupes", () => {
    const ids = identifiersFromFields({ facebook: "https://m.facebook.com/BahayKape", instagram: "@bahay_kape", phone: "09171234567", website: "https://bahaykape.ph" });
    expect(ids).toEqual([
      { kind: "facebook_url", valueNormalized: "facebook.com/bahaykape" },
      { kind: "instagram_handle", valueNormalized: "bahay_kape" },
      { kind: "website_domain", valueNormalized: "bahaykape.ph" },
      { kind: "phone", valueNormalized: "+639171234567" },
    ]);
  });

  it("finds identifiers in a caption", () => {
    const ids = extractIdentifiers(
      "Try Bahay Kape! IG @bahay_kape, FB https://www.facebook.com/BahayKape/?fbclid=1, threads https://www.threads.net/@bahay.kape. Call 0917 123 4567 or see bahaykape.ph",
    );
    expect(ids).toEqual(
      expect.arrayContaining([
        { kind: "facebook_url", valueNormalized: "facebook.com/bahaykape" },
        { kind: "instagram_handle", valueNormalized: "bahay_kape" },
        { kind: "threads_handle", valueNormalized: "bahay.kape" },
        { kind: "phone", valueNormalized: "+639171234567" },
      ]),
    );
  });

  it("does not read numbers inside URLs as phones or emails as handles", () => {
    const ids = extractIdentifiers("https://www.facebook.com/profile.php?id=100012345678 mail me@example.com");
    expect(ids).toEqual([{ kind: "facebook_url", valueNormalized: "facebook.com/profile.php?id=100012345678" }]);
  });
});
