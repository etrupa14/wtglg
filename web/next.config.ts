import type { NextConfig } from "next";

/**
 * Origin of PHOTO_PUBLIC_BASE_URL (S3Mock locally, CloudFront in production), or null when unset/invalid.
 * Note: headers() is evaluated at build time and baked into the build, so this only sees the variable
 * if it is set during `next build`; img-src therefore also allows any https: origin (see below).
 */
function photoOrigin(): string | null {
  const base = process.env.PHOTO_PUBLIC_BASE_URL;
  if (!base) return null;
  try {
    return new URL(base).origin;
  } catch {
    return null;
  }
}

/**
 * Conservative CSP. A nonce-based script-src needs every page rendered per request (the nonce is
 * injected during SSR), which would defeat the static shell / cache components this app relies on,
 * so scripts are deliberately left unrestricted here. This still blocks clickjacking, <base> and
 * <object> injection, form hijacking, and image loads from unexpected origins.
 */
function contentSecurityPolicy(): string {
  const origin = photoOrigin();
  return [
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    // Images: self, data: URLs (blur-up placeholders), any https: origin (sample data hotlinks
    // upload./thumb.wikimedia.org; the production CloudFront domain is a runtime variable, unknown at
    // build time) and the photo origin when known (covers http://localhost S3Mock). Images carry no script risk.
    `img-src 'self' data: https:${origin ? ` ${origin}` : ""}`,
  ].join("; ");
}

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy() },
          // Same set Caddy sends (deploy/Caddyfile); duplicates are harmless and cover non-Caddy setups.
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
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
