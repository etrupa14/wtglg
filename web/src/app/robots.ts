import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

/** Everything public is crawlable except staff screens, personal plans, private links and the API. */
export const ROBOTS_DISALLOW = ["/admin", "/plans", "/p/", "/preview", "/api/"];

/**
 * Crawlers that only collect text to train AI models: they cost traffic and send nobody here. Search engines and AI
 * search (Googlebot, Bingbot, OAI-SearchBot, PerplexityBot...) stay welcome. Polite bots only; the rest meet the
 * per-address cap in src/proxy.ts.
 */
export const AI_TRAINING_BOTS = ["GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "Applebot-Extended", "meta-externalagent", "Bytespider", "Amazonbot"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: ROBOTS_DISALLOW },
      { userAgent: AI_TRAINING_BOTS, disallow: "/" },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
