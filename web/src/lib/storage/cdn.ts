import "server-only";
import { randomUUID } from "node:crypto";
import { CloudFrontClient, CreateInvalidationCommand } from "@aws-sdk/client-cloudfront";

/**
 * Public photo variants are served with `immutable, max-age=1y`, so removing the S3 object alone leaves
 * copies on CloudFront (and in browsers that already have them). An invalidation drops the edge copies.
 */

const globalForCdn = globalThis as unknown as { cloudfront?: CloudFrontClient };

// CloudFront is a global service; the region only matters for signing.
function client(): CloudFrontClient {
  globalForCdn.cloudfront ??= new CloudFrontClient({ region: "us-east-1" });
  return globalForCdn.cloudfront;
}

/**
 * Best-effort: never throws, so a moderation decision that is already saved is not blocked by the cache.
 * Skipped when CLOUDFRONT_DISTRIBUTION_ID is unset (local, tests). Returns whether an invalidation was created.
 */
export async function invalidatePhotoCache(placeId: string, photoId: string): Promise<boolean> {
  const distributionId = process.env.CLOUDFRONT_DISTRIBUTION_ID;
  if (!distributionId) {
    console.debug("[cdn] CLOUDFRONT_DISTRIBUTION_ID is not set; skipping invalidation for photo:", photoId);
    return false;
  }
  try {
    await client().send(
      new CreateInvalidationCommand({
        DistributionId: distributionId,
        InvalidationBatch: {
          CallerReference: randomUUID(),
          Paths: { Quantity: 1, Items: [`/public/${placeId}/${photoId}/*`] },
        },
      }),
    );
    return true;
  } catch (err) {
    console.error("[cdn] invalidation failed for photo:", photoId, err instanceof Error ? err.name : "error");
    return false;
  }
}
