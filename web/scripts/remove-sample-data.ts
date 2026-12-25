/**
 * One-off cleanup: removes the sample places (matched by destination slug + place slug from
 * src/lib/data/sample.ts) and everything that hangs off them. Keeps destinations, categories,
 * staff users, guests and plans (plans just lose the stops).
 * Run with `npm run db:remove-sample`. One transaction, idempotent, prints counts.
 * Storage objects under originals/, processed/ and public/ for those place ids are deleted after the commit.
 */
import { DeleteObjectsCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { and, eq, inArray, or } from "drizzle-orm";
import { auditLog, destinations, photos, placeIdentifiers, planItems, places, slugRedirects, submissions } from "../src/db/schema";
import { places as samplePlaces } from "../src/lib/data/sample";
import { client, db } from "./connect";

async function removeFromStorage(placeIds: string[]) {
  const bucket = process.env.S3_BUCKET;
  if (!bucket || !placeIds.length) return 0;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  const s3 = new S3Client({
    region: process.env.S3_REGION || "ap-northeast-1",
    ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT } : {}),
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
  });
  let deleted = 0;
  for (const prefix of ["originals", "processed", "public"]) {
    for (const placeId of placeIds) {
      let token: string | undefined;
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: `${prefix}/${placeId}/`, ContinuationToken: token }));
        const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
        if (keys.length) {
          await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys } }));
          deleted += keys.length;
        }
        token = page.NextContinuationToken;
      } while (token);
    }
  }
  return deleted;
}

async function run() {
  const counts: Record<string, number> = {};
  const placeIds: string[] = [];

  await db.transaction(async (tx) => {
    const destinationIds = new Map((await tx.select({ id: destinations.id, slug: destinations.slug }).from(destinations)).map((d) => [d.slug, d.id]));
    const matches = samplePlaces.flatMap((p) => {
      const destinationId = destinationIds.get(p.destinationSlug);
      return destinationId ? [and(eq(places.destinationId, destinationId), eq(places.slug, p.slug))] : [];
    });
    const found = matches.length ? await tx.select({ id: places.id }).from(places).where(or(...matches)) : [];
    placeIds.push(...found.map((r) => r.id));
    counts.places = placeIds.length;
    if (!placeIds.length) return;

    const photoIds = (await tx.select({ id: photos.id }).from(photos).where(inArray(photos.placeId, placeIds))).map((r) => r.id);
    const entityIds = [...placeIds, ...photoIds];

    // Places a non-sample place was merged into would dangle: detach them.
    const detached = await tx.update(places).set({ mergedIntoId: null }).where(inArray(places.mergedIntoId, placeIds)).returning({ id: places.id });
    counts.mergedLinksCleared = detached.filter((r) => !placeIds.includes(r.id)).length;

    counts.planItems = (await tx.delete(planItems).where(inArray(planItems.placeId, placeIds)).returning()).length;
    counts.submissions = (await tx.delete(submissions).where(inArray(submissions.placeId, placeIds)).returning()).length;
    counts.slugRedirects = (await tx.delete(slugRedirects).where(inArray(slugRedirects.placeId, placeIds)).returning()).length;
    counts.placeIdentifiers = (await tx.delete(placeIdentifiers).where(inArray(placeIdentifiers.placeId, placeIds)).returning()).length;
    counts.photos = (await tx.delete(photos).where(inArray(photos.placeId, placeIds)).returning()).length;
    counts.auditLog = (
      await tx
        .delete(auditLog)
        .where(and(inArray(auditLog.entityType, ["place", "photo"]), inArray(auditLog.entityId, entityIds)))
        .returning()
    ).length;
    await tx.delete(places).where(inArray(places.id, placeIds));
  });

  counts.storageObjects = await removeFromStorage(placeIds);
  console.log("Removed sample data:", counts);
}

run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => client.end());
