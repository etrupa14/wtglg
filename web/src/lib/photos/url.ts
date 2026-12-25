import type { PhotoVariant } from "@/db/schema";

/**
 * Public URL for a stored object. Keys that are already absolute URLs (sample data hotlinked from
 * Wikimedia Commons) are returned as-is; everything else lives under PHOTO_PUBLIC_BASE_URL
 * (S3Mock locally, CloudFront in production).
 */
export function publicPhotoUrl(key: string): string {
  if (/^https?:\/\//.test(key)) return key;
  const base = process.env.PHOTO_PUBLIC_BASE_URL ?? "";
  return `${base.replace(/\/$/, "")}/${key.replace(/^\//, "")}`;
}

/** The smallest processed variant at least `width` wide (or the largest available). */
export function pickVariant(variants: PhotoVariant[], width: number): PhotoVariant | undefined {
  const sorted = [...variants].sort((a, b) => a.width - b.width);
  return sorted.find((v) => v.width >= width) ?? sorted.at(-1);
}

/** Best URL for showing a photo at about `width` CSS pixels; falls back to the original. */
export function photoSrc(photo: { storageKey: string; variants: PhotoVariant[] }, width = 960): string {
  const variant = pickVariant(photo.variants, width);
  return publicPhotoUrl(variant ? variant.key : photo.storageKey);
}
