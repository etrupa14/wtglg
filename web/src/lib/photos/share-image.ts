import "server-only";
import sharp from "sharp";
import { errorCode } from "@/lib/log";

/**
 * A photo as a JPEG data URL, cropped to the share card. Our photos are WebP, which `ImageResponse` can't draw (it
 * leaves the space blank without an error). Undefined when it can't be loaded: the card then keeps the brand colours.
 */
export async function shareImage(src: string, size: { width: number; height: number }): Promise<string | undefined> {
  try {
    const res = await fetch(src, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer())).resize(size.width, size.height, { fit: "cover" }).jpeg({ quality: 80 }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch (err) {
    console.error("[share-card] photo not used:", errorCode(err));
    return undefined;
  }
}
