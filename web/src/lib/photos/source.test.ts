import { describe, expect, it } from "vitest";
import { PHOTO_SOURCES, autoCredit, creditFor, effectiveSource, isPhotoSource, isPostUrl, needsChecklist } from "./source";

describe("photo source helpers", () => {
  it("auto-credit per source", () => {
    expect(autoCredit("facebook", "Yohannes Cafe")).toBe("Yohannes Cafe on Facebook");
    expect(autoCredit("instagram", "Yohannes Cafe")).toBe("Yohannes Cafe on Instagram");
    expect(autoCredit("threads", " Yohannes Cafe ")).toBe("Yohannes Cafe on Threads");
    expect(autoCredit("website", "Yohannes Cafe")).toBe("Yohannes Cafe website");
    expect(autoCredit("own_photo", "Yohannes Cafe")).toBe("wtggrlg");
    expect(autoCredit("owner_sent", "Yohannes Cafe")).toBe("Yohannes Cafe");
  });

  it("a credit staff typed always wins; empty falls back to the source's, or nothing without a source", () => {
    expect(creditFor("Juan Dela Cruz", "instagram", "Tasa")).toBe("Juan Dela Cruz");
    expect(creditFor("   ", "instagram", "Tasa")).toBe("Tasa on Instagram");
    expect(creditFor(undefined, "own_photo", "Tasa")).toBe("wtggrlg");
    expect(creditFor("", null, "Tasa")).toBe("");
  });

  it("batch choice applies unless a photo has its own", () => {
    expect(effectiveSource("instagram", null)).toBe("instagram");
    expect(effectiveSource("instagram", undefined)).toBe("instagram");
    expect(effectiveSource("instagram", "own_photo")).toBe("own_photo");
    expect(effectiveSource(null, "website")).toBe("website");
    expect(effectiveSource(null, null)).toBeNull();
  });

  it("the checklist is for social and website photos only", () => {
    expect(PHOTO_SOURCES.filter((s) => needsChecklist(s))).toEqual(["facebook", "instagram", "threads", "website"]);
    expect(needsChecklist(null)).toBe(false);
  });

  it("validates sources and post links", () => {
    expect(isPhotoSource("threads")).toBe(true);
    expect(isPhotoSource("tiktok")).toBe(false);
    expect(isPostUrl("https://www.instagram.com/p/abc/")).toBe(true);
    expect(isPostUrl("http://example.com")).toBe(true);
    expect(isPostUrl("javascript:alert(1)")).toBe(false);
    expect(isPostUrl("instagram.com/p/abc")).toBe(false);
    expect(isPostUrl("https://localhost")).toBe(false);
  });
});
