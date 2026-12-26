// Builds the raster app icons from the brand art in public/brand/ and src/app/icon.svg.
//   npm run brand:icons
// Writes: src/app/apple-icon.png (180), public/icons/icon-192.png, icon-512.png, icon-maskable-512.png.
import sharp from "sharp";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const VIOLET = "#6d28d9"; // --violet (light)
const lg = await readFile(join(root, "public/brand/pose-lg.svg"));
const [lgW, lgH] = [262, 190]; // viewBox of pose-lg.svg minus the 6/4 origin offset

/** The scramble centred on a violet square. `fill` is the share of the side the art may use; `radius` rounds the corners. */
async function scramble(size, fill, radius = 0) {
  const w = Math.round(size * fill);
  const h = Math.round((w * lgH) / lgW);
  const art = await sharp(lg, { density: Math.ceil((72 * w) / lgW) * 2 }).resize(w, h).png().toBuffer();
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="${VIOLET}"/></svg>`,
  );
  return sharp(bg).composite([{ input: art, left: Math.round((size - w) / 2), top: Math.round((size - h) / 2) }]).png({ compressionLevel: 9 });
}

await mkdir(join(root, "public/icons"), { recursive: true });
// iOS masks apple-touch-icon itself: full-bleed square.
await (await scramble(180, 0.8)).toFile(join(root, "src/app/apple-icon.png"));
// "any" icons: rounded tile.
await (await scramble(192, 0.78, 192 * 0.22)).toFile(join(root, "public/icons/icon-192.png"));
await (await scramble(512, 0.78, 512 * 0.22)).toFile(join(root, "public/icons/icon-512.png"));
// Maskable: full bleed, art inside the central safe zone (a circle of 80% of the side; the art's diagonal stays within it).
await (await scramble(512, 0.6)).toFile(join(root, "public/icons/icon-maskable-512.png"));
console.log("brand icons written");
