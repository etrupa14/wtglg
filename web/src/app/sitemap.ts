import type { MetadataRoute } from "next";
import { getSitemapData, type SitemapData } from "@/lib/data";
import { absoluteUrl } from "@/lib/site";

/**
 * Cities with places, indexable landing pages (>= 3 places; from the SEO job's `seo_pages`) and approved places,
 * each with its last change. Cached (tags `places` + `seo`): the SEO job and place changes expire it.
 */
export function buildSitemap(data: SitemapData): MetadataRoute.Sitemap {
  const entry = (path: string, lastmod: string | null, priority: number): MetadataRoute.Sitemap[number] => ({
    url: absoluteUrl(path),
    ...(lastmod ? { lastModified: lastmod } : {}),
    priority,
  });
  const newest = [...data.cities.map((c) => c.lastmod), ...data.pages.map((p) => p.lastmod)].filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;
  return [
    entry("/", newest, 1),
    ...data.cities.map((c) => entry(`/${c.slug}`, c.lastmod, 0.8)),
    ...data.pages.map((p) => entry(p.path, p.lastmod, 0.7)),
    ...data.places.map((p) => entry(p.path, p.lastmod, 0.6)),
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap(await getSitemapData());
}
