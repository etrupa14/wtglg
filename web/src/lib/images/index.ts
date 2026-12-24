import sharp from "sharp";
import type { PhotoVariant } from "@/db/schema";

export const VARIANT_WIDTHS = [480, 960, 1600] as const;
const WEBP_QUALITY = 80;
const MAX_PIXELS = 100_000_000;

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
  const base = () => sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate();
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
