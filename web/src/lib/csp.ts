/**
 * Content-Security-Policy for every page. Pure (reads the environment it is given), so next.config.ts can use it
 * and tests can check it. Note: Next evaluates `headers()` at build time and bakes the result in, so variables only
 * count if they are set during `next build`; the production origins below therefore don't depend on them.
 */

type Env = Partial<Record<"PHOTO_PUBLIC_BASE_URL" | "S3_ENDPOINT" | "S3_REGION" | "NODE_ENV", string | undefined>>;

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy(env: Env): string {
  const photo = originOf(env.PHOTO_PUBLIC_BASE_URL);
  const s3Endpoint = originOf(env.S3_ENDPOINT);
  const region = /^[a-z0-9-]+$/.test(env.S3_REGION ?? "") ? env.S3_REGION : "ap-northeast-1";
  const dev = env.NODE_ENV !== "production";

  // Where the browser may send fetch/XHR/WebSocket: this site (server actions), and the direct-to-S3 photo upload
  // (presigned PUT). In production that is the bucket's own host on S3 in our region (virtual-hosted or path style);
  // locally it is the S3Mock endpoint. Dev also needs the Next.js HMR websocket.
  const connect = [
    "'self'",
    `https://*.s3.${region}.amazonaws.com`,
    `https://s3.${region}.amazonaws.com`,
    ...(s3Endpoint ? [s3Endpoint] : []),
    ...(dev ? ["ws://localhost:*", "ws://127.0.0.1:*", "ws://[::1]:*"] : []),
  ];

  return [
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    `connect-src ${connect.join(" ")}`,
    // Images: self, data: URLs (blur-up placeholders), any https: origin (sample data hotlinks
    // upload./thumb.wikimedia.org; the production CloudFront domain is a runtime variable, unknown at
    // build time) and the photo origin when known (covers http://localhost S3Mock). Images carry no script risk.
    `img-src 'self' data: blob: https:${photo ? ` ${photo}` : ""}`,
  ].join("; ");
}
