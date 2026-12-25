import { describe, expect, it } from "vitest";
import sharp, { type WriteableMetadata } from "sharp";
import { cleanOriginal, processImage } from "./index";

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
      expect(meta.xmp).toBeUndefined();
      expect(meta.iptc).toBeUndefined();
    }
    expect(out.placeholder).toMatch(/^data:image\/webp;base64,/);
    const tiny = await sharp(Buffer.from(out.placeholder.split(",")[1], "base64")).metadata();
    expect(tiny.exif).toBeUndefined();
  });

  it("cleanOriginal strips EXIF/GPS, keeps the format and applies rotation", async () => {
    const src = await jpeg(1000, 600, {
      orientation: 6,
      exif: { IFD3: { GPSLatitudeRef: "N", GPSLatitude: "14/1 35/1 0/1" } },
    });
    const out = await cleanOriginal(src);
    expect(out.contentType).toBe("image/jpeg");
    const meta = await sharp(out.buffer).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    expect(meta.xmp).toBeUndefined();
    expect(meta.width).toBe(600);
    expect(meta.height).toBe(1000);
  });

  it("accepts jpeg, png and webp only", async () => {
    const png = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#fff" } }).png().toBuffer();
    const webp = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#fff" } }).webp().toBuffer();
    expect((await processImage(png)).width).toBe(100);
    expect((await processImage(webp)).width).toBe(100);
    for (const buf of [
      await sharp({ create: { width: 100, height: 100, channels: 3, background: "#fff" } }).gif().toBuffer(),
      await sharp({ create: { width: 100, height: 100, channels: 3, background: "#fff" } }).tiff().toBuffer(),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'),
    ]) {
      await expect(processImage(buf)).rejects.toThrow(/unsupported image format/i);
    }
  });

  it("refuses images over the pixel limit (decompression bombs)", async () => {
    const bomb = await sharp({ create: { width: 6500, height: 6500, channels: 3, background: "#000" } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(1_000_000); // tiny on the wire, 42 megapixels once decoded
    await expect(processImage(bomb)).rejects.toThrow(/pixel/i);
    const ok = await sharp({ create: { width: 5000, height: 5000, channels: 3, background: "#000" } }).png().toBuffer();
    expect((await processImage(ok)).width).toBe(5000);
  });

  it("rejects non-images", async () => {
    await expect(processImage(Buffer.from("not an image"))).rejects.toThrow();
  });
});
