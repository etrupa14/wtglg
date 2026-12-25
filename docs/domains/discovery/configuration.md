# Discovery — configuration

| Type | Name | Purpose | Values / default |
|---|---|---|---|
| Next config | `cacheComponents` (`web/next.config.ts`) | Enables `"use cache"`, `cacheTag`, `cacheLife` and requires non-empty `generateStaticParams` | `true` |
| Next config | `output` | Standalone server bundle for the Docker image | `"standalone"` |
| Next config | `poweredByHeader`, `headers()` | No `X-Powered-By`; security headers and a conservative CSP on every path (see [architecture](../../architecture.md#security-and-privacy)) | `false`; HSTS, nosniff, `X-Frame-Options: DENY`, `Referrer-Policy`, CSP without `script-src` |
| Constant | `MAX_STOPS` (`app/plans/shared/page.tsx`) | Stops resolved from a shared-plan link | 20 |
| Cache profile | `cacheLife("minutes")` | Places, destinations, top picks, recent photos | Next built-in "minutes" profile |
| Cache profile | `cacheLife("hours")` | Categories | Next built-in "hours" profile |
| Cache tag | `places` | Cross-destination lists | Expired by `revalidatePublicData` |
| Cache tag | `destination:<slug>` | One destination's page, places and detail pages | Expired by `revalidatePublicData([slug])` |
| Cache tag | `categories` | `listCategories` | Expired by every `revalidatePublicData` call |
| Constant | `BUILD_QUERY_TIMEOUT_MS` (`lib/data/index.ts`) | Max wait per query during `next build` | 8000 ms |
| Constant | `PLACEHOLDER_PARAM` | Static param when nothing can be prerendered | `"__placeholder__"` |
| Constant | `RADIUS_KM` (`app/near/NearMe.tsx`) | Near me radius | 60 |
| Constant | `MAX_WAYPOINTS` (`lib/maps.ts`) | Waypoints per Google Maps link | 9 |
| Env var | `DATABASE_URL` | Postgres connection; the db module throws when unset (lazy-imported by the data layer) | name only; see `web/.env.example` |
| Env var | `PHOTO_PUBLIC_BASE_URL` | Prefix for stored photo keys (S3Mock locally, CloudFront in production); absolute keys bypass it | name only |
| Env var | `NEXT_PHASE` | Set by Next; `phase-production-build` turns on the build fallback | set by Next, not by you |
