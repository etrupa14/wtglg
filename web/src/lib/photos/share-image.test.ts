import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { shareImage } from "./share-image";

const size = { width: 1200, height: 630 };
afterEach(() => vi.unstubAllGlobals());

describe("shareImage", () => {
  it("turns a WebP photo into a JPEG that fits the card", async () => {
    const webp = await sharp({ create: { width: 480, height: 640, channels: 3, background: "#e67e22" } }).webp().toBuffer();
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array(webp)));
    const url = await shareImage("https://cdn.test/a.webp", size);
    const meta = await sharp(Buffer.from(url!.replace("data:image/jpeg;base64,", ""), "base64")).metadata();
    expect(meta).toMatchObject({ format: "jpeg", ...size });
  });

  it("gives nothing when the photo is missing or broken, so the card still renders", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () => new Response("no", { status: 403 }));
    expect(await shareImage("https://cdn.test/a.webp", size)).toBeUndefined();
    vi.stubGlobal("fetch", async () => new Response("not an image"));
    expect(await shareImage("https://cdn.test/a.webp", size)).toBeUndefined();
    log.mockRestore();
  });
});
