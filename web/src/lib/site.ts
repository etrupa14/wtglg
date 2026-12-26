/** The public origin of the site (APP_URL), without a trailing slash. Used for canonical URLs, the sitemap and IndexNow. */
export function siteUrl(): string {
  const raw = process.env.APP_URL?.trim() || "http://localhost:3000";
  try {
    return new URL(raw).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export const absoluteUrl = (path: string) => `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
