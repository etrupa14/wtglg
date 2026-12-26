import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

/** Everything public is crawlable except staff screens, personal plans, private links and the API. */
export const ROBOTS_DISALLOW = ["/admin", "/plans", "/p/", "/preview", "/api/"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ROBOTS_DISALLOW }],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
