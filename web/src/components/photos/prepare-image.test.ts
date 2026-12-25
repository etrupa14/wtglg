import { describe, expect, it } from "vitest";
import { photoErrorMessage } from "./messages";
import { classifyFile, fitWithin, MAX_LONG_EDGE } from "./prepare-image";
import type { PhotoErrorCode } from "./types";

describe("fitWithin", () => {
  it("leaves small images alone", () => {
    expect(fitWithin(1200, 800)).toEqual({ width: 1200, height: 800 });
    expect(fitWithin(MAX_LONG_EDGE, 100)).toEqual({ width: MAX_LONG_EDGE, height: 100 });
  });
  it("scales the long edge down to 2560, keeping the ratio", () => {
    expect(fitWithin(5120, 2880)).toEqual({ width: 2560, height: 1440 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1920, height: 2560 });
  });
  it("never produces a zero side", () => {
    expect(fitWithin(100000, 1).height).toBe(1);
  });
});

describe("classifyFile", () => {
  it("accepts jpeg, png and webp", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) expect(classifyFile({ name: "a", type })).toBe("supported");
  });
  it("recognises HEIC by type or, when the type is empty, by extension", () => {
    expect(classifyFile({ name: "IMG_1.HEIC", type: "image/heic" })).toBe("heic");
    expect(classifyFile({ name: "IMG_1.heif", type: "" })).toBe("heic");
  });
  it("falls back to the extension only when the type is missing", () => {
    expect(classifyFile({ name: "a.jpg", type: "" })).toBe("supported");
    expect(classifyFile({ name: "a.jpg", type: "image/gif" })).toBe("unsupported");
  });
  it("rejects everything else", () => {
    for (const type of ["image/gif", "image/svg+xml", "application/pdf", "image/tiff"]) {
      expect(classifyFile({ name: "x", type })).toBe("unsupported");
    }
  });
});

describe("error messages", () => {
  it("has a distinct, friendly message for every upload error code", () => {
    const codes: PhotoErrorCode[] = [
      "rights_required", "invalid", "place_not_found", "photo_not_found", "upload_missing", "upload_invalid",
      "not_approved", "not_processed", "place_unavailable", "forbidden", "rate_limited", "unexpected",
    ];
    const messages = codes.map(photoErrorMessage);
    expect(new Set(messages).size).toBe(codes.length);
    for (const m of messages) expect(m).not.toMatch(/_/);
  });
});
