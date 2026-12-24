import { describe, expect, it } from "vitest";
import sharp, { type WriteableMetadata } from "sharp";
import { processImage } from "./index";

const jpeg = (w: number, h: number, extra?: WriteableMetadata) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#c0392b" } })
    .withMetadata(extra)
    .jpeg()
    .toBuffer();

describe("processImage", () => {
  it("produces 480/960/1600 WebP variants without upscaling", async () => {
    const out = await processImage(await jpeg(2400, 1200));
    expect(out.variants.map((v) => v.width)).toEqual([480, 960, 1600]);
    expect(out.variants.map((v) => v.height)).toEqual([240, 480, 800]);
    expect(out.width).toBe(2400);
    for (const v of out.variants) expect((await sharp(v.buffer).metadata()).format).toBe("webp");
  });

  it("does not upscale small images", async () => {
    const out = await processImage(await jpeg(700, 500));
    expect(out.variants.map((v) => v.width)).toEqual([480]);
    const tiny = await processImage(await jpeg(200, 100));
    expect(tiny.variants.map((v) => v.width)).toEqual([200]);
  });

  it("applies EXIF orientation", async () => {
    const out = await processImage(await jpeg(1000, 500, { orientation: 6 }));
    expect(out.width).toBe(500);
    expect(out.height).toBe(1000);
    expect(out.variants[0].height).toBeGreaterThan(out.variants[0].width);
  });

  it("strips EXIF including GPS", async () => {
    const src = await jpeg(1000, 600, {
      exif: { IFD0: { Copyright: "x" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "14/1 35/1 0/1" } },
    });
    expect((await sharp(src).metadata()).exif).toBeDefined();
    const out = await processImage(src);
    for (const v of out.variants) {
      const meta = await sharp(v.buffer).metadata();
      expect(meta.exif).toBeUndefined();
      expect(meta.icc).toBeUndefined();
    }
    expect(out.placeholder).toMatch(/^data:image\/webp;base64,/);
  });

  it("rejects non-images", async () => {
    await expect(processImage(Buffer.from("not an image"))).rejects.toThrow();
  });
});
