import sharp from "sharp";
import type { PhotoVariant } from "@/db/schema";

export const VARIANT_WIDTHS = [480, 960, 1600] as const;
const WEBP_QUALITY = 80;
// 40 megapixels: above any phone camera, far below a decompression bomb.
const MAX_PIXELS = 40_000_000;
const ALLOWED_FORMATS: readonly string[] = ["jpeg", "png", "webp"];

// Decoded pixel buffers are large and uploads are one-off: don't keep them (or file handles) cached.
sharp.cache(false);

export type ProcessedVariant = Omit<PhotoVariant, "key"> & { buffer: Buffer };
export type ProcessedImage = {
  /** Dimensions of the original after EXIF rotation. */
  width: number;
  height: number;
  variants: ProcessedVariant[];
  /** ~16px wide WebP as a data URL, for blur-up placeholders. */
  placeholder: string;
};

/**
 * Auto-rotate by EXIF, drop all metadata (sharp strips EXIF/GPS/ICC unless withMetadata is called),
 * and emit WebP variants. Never upscales: widths larger than the source are skipped, and a source
 * narrower than the smallest width yields one variant at its own width.
 */
export async function processImage(input: Buffer): Promise<ProcessedImage> {
  const options = { limitInputPixels: MAX_PIXELS, failOn: "error" } as const;
  // Decide by what the bytes really are, not by the claimed content type (SVG, GIF, TIFF, ... are out).
  const { format } = await sharp(input, options).metadata();
  if (!format || !ALLOWED_FORMATS.includes(format)) throw new Error(`Unsupported image format: ${format ?? "unknown"}`);
  const base = () => sharp(input, options).rotate();
  const { data, info } = await base().toBuffer({ resolveWithObject: true });
  const width = info.width;
  const height = info.height;
  const oriented = sharp(data);

  const widths: number[] = VARIANT_WIDTHS.filter((w) => w <= width);
  if (widths.length === 0) widths.push(width);

  const variants: ProcessedVariant[] = [];
  for (const w of widths) {
    const out = await oriented
      .clone()
      .resize({ width: w, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });
    variants.push({ width: out.info.width, height: out.info.height, buffer: out.data });
  }

  const tiny = await oriented
    .clone()
    .resize({ width: 16, withoutEnlargement: true })
    .webp({ quality: 40 })
    .toBuffer();
  return { width, height, variants, placeholder: `data:image/webp;base64,${tiny.toString("base64")}` };
}

const MIME: Record<string, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/**
 * The private original, re-saved without metadata (EXIF incl. GPS, XMP, IPTC, ICC) and with its
 * EXIF rotation applied, so a stored original can't reveal where or with what it was taken.
 * Same format as the input; JPEG/WebP at high quality, PNG lossless.
 */
export async function cleanOriginal(input: Buffer): Promise<{ buffer: Buffer; contentType: string }> {
  const options = { limitInputPixels: MAX_PIXELS, failOn: "error" } as const;
  const { format } = await sharp(input, options).metadata();
  if (!format || !ALLOWED_FORMATS.includes(format)) throw new Error(`Unsupported image format: ${format ?? "unknown"}`);
  const base = sharp(input, options).rotate();
  const out =
    format === "png" ? base.png() : format === "webp" ? base.webp({ quality: 92 }) : base.jpeg({ quality: 92, mozjpeg: true });
  return { buffer: await out.toBuffer(), contentType: MIME[format] };
}
