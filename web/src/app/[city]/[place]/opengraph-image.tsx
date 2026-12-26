import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PLACEHOLDER_PARAM, listPlaceParams } from "@/lib/data";
import { shareImage } from "@/lib/photos/share-image";
import { permittedCover } from "@/lib/seo/structured-data";
import { placeWhere } from "@/lib/where";
import { resolveCityPath } from "../_views/resolve";

export const alt = "A spot on wtggrlg";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export async function generateStaticParams() {
  return listPlaceParams();
}

const extraBold = readFile(join(process.cwd(), "src/app/_fonts/PlusJakartaSans-ExtraBold.ttf"));
const medium = readFile(join(process.cwd(), "src/app/_fonts/PlusJakartaSans-Medium.ttf"));

/**
 * The share card for a place: the name and "Buting, Pasig" over a photo we hold rights to (Photo.permitted), or over
 * the brand colours when there is none. Never a scraped or credited-to-someone-else photo. Landing pages
 * ("Coffee in Pasig") always get the brand card: they carry no photos.
 */
export default async function Image({ params }: { params: Promise<{ city: string; place: string }> }) {
  const { city, place: slug } = await params;
  const found = city === PLACEHOLDER_PARAM ? null : await resolveCityPath(city, slug);
  let title = "wtggrlg";
  let line = "Good spots around here, from people who live here.";
  let photo: string | undefined;
  if (found?.kind === "place") {
    title = found.place.name;
    line = placeWhere(found.place, found.destination.name);
    const cover = permittedCover(found.place)?.src;
    photo = cover && (await shareImage(cover, size));
  } else if (found?.kind === "landing") {
    // Landing pages are text-first: always the brand card, never a photo.
    const n = found.landing.entries.length + found.landing.others.length;
    title = found.landing.heading;
    line = `${n} ${n === 1 ? "spot" : "spots"} worth it`;
  }
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "linear-gradient(135deg, #6d28d9, #1d4ed8)" }}>
        {photo && <img src={photo} alt="" width={1200} height={630} style={{ position: "absolute", inset: 0, width: 1200, height: 630, objectFit: "cover" }} />}
        <div style={{ position: "absolute", inset: 0, display: "flex", background: "linear-gradient(180deg, rgba(11,11,16,0) 35%, rgba(11,11,16,0.85) 100%)" }} />
        <div style={{ position: "absolute", left: 64, right: 64, bottom: 56, display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 800, color: "#ffffff", letterSpacing: -2, lineHeight: 1.05 }}>{title}</div>
          <div style={{ marginTop: 16, fontSize: 36, fontWeight: 500, color: "#e4e4ea" }}>{line}</div>
          <div style={{ marginTop: 28, display: "flex", fontSize: 34, fontWeight: 800, transform: "skewX(-8deg)" }}>
            <span style={{ color: "#ffffff" }}>wtg</span>
            <span style={{ color: "#c4b5fd" }}>gr</span>
            <span style={{ color: "#93c5fd" }}>lg</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Plus Jakarta Sans", data: await extraBold, weight: 800, style: "normal" },
        { name: "Plus Jakarta Sans", data: await medium, weight: 500, style: "normal" },
      ],
    },
  );
}
