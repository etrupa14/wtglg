import { describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn(), revalidateTag: vi.fn() }));
const connection = vi.hoisted(() => vi.fn());
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), connection }));
vi.mock("@/lib/data", () => ({ getSitemapData: async () => ({ cities: [], pages: [], places: [] }) }));
import robots, { AI_TRAINING_BOTS } from "./robots";
import sitemap, { buildSitemap } from "./sitemap";

describe("robots.txt", () => {
  it("keeps staff, personal and private pages and the API out, and points at the sitemap", () => {
    vi.stubEnv("APP_URL", "https://wtggrlg.test");
    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule.disallow).toEqual(expect.arrayContaining(["/admin", "/plans", "/p/", "/preview", "/api/"]));
    expect(rule.allow).toBe("/");
    expect(r.rules).toContainEqual({ userAgent: AI_TRAINING_BOTS, disallow: "/" });
    expect(r.sitemap).toBe("https://wtggrlg.test/sitemap.xml");
    vi.unstubAllEnvs();
  });
});

describe("sitemap", () => {
  it("lists the home page, cities, indexable landing pages and places with lastmod, as absolute URLs", () => {
    vi.stubEnv("APP_URL", "https://wtggrlg.test");
    const map = buildSitemap({
      cities: [{ slug: "pasig", lastmod: "2026-12-20T00:00:00.000Z" }],
      pages: [{ path: "/pasig/coffee", lastmod: "2026-12-22T00:00:00.000Z" }],
      places: [{ path: "/pasig/yohannes-cafe", lastmod: "2026-12-21T00:00:00.000Z" }],
    });
    expect(map.map((e) => e.url)).toEqual(["https://wtggrlg.test/", "https://wtggrlg.test/about", "https://wtggrlg.test/pasig", "https://wtggrlg.test/pasig/coffee", "https://wtggrlg.test/pasig/yohannes-cafe"]);
    expect(map[0].lastModified).toBe("2026-12-22T00:00:00.000Z");
    expect(map[3].lastModified).toBe("2026-12-22T00:00:00.000Z");
    vi.unstubAllEnvs();
  });

  it("waits for a request, so a build without the database can't bake in an empty one", async () => {
    await sitemap();
    expect(connection).toHaveBeenCalled();
  });
});
