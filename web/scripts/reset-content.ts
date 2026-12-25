/**
 * Deletes ALL content from the local database (places, photos, destinations, categories, plans, guests,
 * submissions, imports, audit log) and the stored photo files. Staff logins are kept.
 * Local only: refuses NODE_ENV=production or a non-local database host.
 * Usage: npm run db:reset-content
 */
import { sql } from "drizzle-orm";
import { client, db } from "./connect";

const TABLES = [
  "plan_items", "plans", "photos", "place_identifiers", "slug_redirects", "submissions", "source_imports",
  "places", "staff_scopes", "categories", "destinations", "guests", "audit_log",
] as const;

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to run with NODE_ENV=production.");
  const host = new URL(process.env.DATABASE_URL!).hostname;
  if (!["localhost", "127.0.0.1", "::1", "db"].includes(host)) throw new Error(`Refusing to run against non-local database host "${host}".`);

  const counts: Record<string, number> = {};
  await db.transaction(async (tx) => {
    for (const t of TABLES) {
      const [row] = await tx.execute<{ n: number }>(sql.raw(`select count(*)::int as n from "${t}"`));
      counts[t] = row.n;
    }
    await tx.execute(sql.raw(`truncate ${TABLES.map((t) => `"${t}"`).join(", ")}`));
  });
  console.table(counts);

  // Stored photo files (local S3Mock). Best effort, after the DB commit.
  if (process.env.S3_BUCKET) {
    const { S3Client, ListObjectsV2Command, DeleteObjectsCommand } = await import("@aws-sdk/client-s3");
    const s3 = new S3Client({
      region: process.env.S3_REGION, endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
      credentials: process.env.S3_ACCESS_KEY_ID ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" } : undefined,
    });
    let removed = 0;
    for (const prefix of ["originals/", "processed/", "public/"]) {
      let token: string | undefined;
      do {
        const page = await s3.send(new ListObjectsV2Command({ Bucket: process.env.S3_BUCKET, Prefix: prefix, ContinuationToken: token }));
        const keys = (page.Contents ?? []).map((o) => ({ Key: o.Key! }));
        if (keys.length) { await s3.send(new DeleteObjectsCommand({ Bucket: process.env.S3_BUCKET, Delete: { Objects: keys } })); removed += keys.length; }
        token = page.NextContinuationToken;
      } while (token);
    }
    console.log(`storage objects removed: ${removed}`);
  }
}

main().then(() => client.end()).catch(async (e) => { console.error(e instanceof Error ? e.message : e); await client.end(); process.exit(1); });
