import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./src/lib/csp";
import { TOPIC_REDIRECTS } from "./src/lib/topics";

// Conservative CSP (see src/lib/csp.ts). A nonce-based script-src needs every page rendered per request, which would
// defeat the static shell / cache components this app relies on, so scripts are deliberately left unrestricted.

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // A real 308, which a redirect inside a prerendered page can't send (it becomes a 200 with a refresh tag).
  async redirects() {
    return Object.entries(TOPIC_REDIRECTS).flatMap(([from, to]) => [
      { source: `/:city/${from}`, destination: `/:city/${to}`, permanent: true },
      { source: `/:city/:hood/${from}`, destination: `/:city/:hood/${to}`, permanent: true },
    ]);
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy(process.env) },
          // Same set Caddy sends (deploy/Caddyfile); duplicates are harmless and cover non-Caddy setups.
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      // Business preview pages carry a private token in the URL: never leak it in a Referer, never index it,
      // never cache it. Applied after the rule above, so these values win for the keys they share.
      {
        source: "/preview/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store, private" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
