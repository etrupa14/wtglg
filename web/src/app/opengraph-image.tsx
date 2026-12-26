import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "wtggrlg — where to go, get ready, let's go";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const mark = await readFile(join(process.cwd(), "public/brand/pose-lg.svg"), "base64");
const extraBold = await readFile(join(process.cwd(), "src/app/_fonts/PlusJakartaSans-ExtraBold.ttf"));
const medium = await readFile(join(process.cwd(), "src/app/_fonts/PlusJakartaSans-Medium.ttf"));

/** Default share card: the scramble, the wordmark in its three beats, one line in our voice. */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", background: "#ffffff", padding: "0 80px", gap: 56 }}>
        <img src={`data:image/svg+xml;base64,${mark}`} width={400} height={290} alt="" />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 150, fontWeight: 800, letterSpacing: -6, lineHeight: 1, transform: "skewX(-8deg)" }}>
            <span style={{ color: "#0b0b10" }}>wtg</span>
            <span style={{ color: "#6d28d9" }}>gr</span>
            <span style={{ color: "#1d4ed8" }}>lg</span>
          </div>
          <div style={{ marginTop: 28, fontSize: 38, fontWeight: 500, color: "#5b5b68", lineHeight: 1.3 }}>Where ya from? We live here.</div>
          <div style={{ fontSize: 38, fontWeight: 500, color: "#5b5b68", lineHeight: 1.3 }}>Come through.</div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Plus Jakarta Sans", data: extraBold, weight: 800, style: "normal" },
        { name: "Plus Jakarta Sans", data: medium, weight: 500, style: "normal" },
      ],
    },
  );
}
