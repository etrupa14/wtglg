import "server-only";
import { PgBoss } from "pg-boss";

export const PHOTO_PROCESS_QUEUE = "photo.process";
export const RETENTION_QUEUE = "retention.purge";
/** Daily at 03:17 UTC (an off-minute, so it doesn't line up with other jobs on the hour). */
export const RETENTION_CRON = "17 3 * * *";
export type PhotoProcessJob = { photoId: string };

type JobsGlobal = { boss?: Promise<PgBoss>; workersStarted?: boolean };
const g = globalThis as unknown as { __wtglgJobs?: JobsGlobal };
const state: JobsGlobal = (g.__wtglgJobs ??= {});

export function jobsDisabled(): boolean {
  return process.env.JOBS_DISABLED === "1";
}

/** One pg-boss instance per process, in its own `pgboss` schema (created on first start). */
export function getBoss(): Promise<PgBoss> {
  if (!state.boss) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    const boss = new PgBoss({ connectionString, schema: "pgboss", max: 3 });
    boss.on("error", (err) => console.error("[jobs] pg-boss error", err));
    state.boss = boss
      .start()
      .then(async () => {
        await boss.createQueue(PHOTO_PROCESS_QUEUE, {
          retryLimit: 5,
          retryDelay: 15,
          retryBackoff: true,
          retryDelayMax: 600,
          expireInSeconds: 300,
        });
        await boss.createQueue(RETENTION_QUEUE, { retryLimit: 3, retryDelay: 300, retryBackoff: true, expireInSeconds: 1800 });
        return boss;
      })
      .catch((err) => {
        state.boss = undefined;
        throw err;
      });
  }
  return state.boss;
}

/** Queue processing for a photo. singletonKey dedupes while a job for the same photo is waiting. */
export async function enqueuePhotoProcessing(photoId: string): Promise<void> {
  if (jobsDisabled()) return;
  const boss = await getBoss();
  await boss.send(PHOTO_PROCESS_QUEUE, { photoId } satisfies PhotoProcessJob, { singletonKey: photoId });
}

/** Idempotent: safe to call from register() more than once. */
export async function startWorkers(): Promise<void> {
  if (jobsDisabled() || state.workersStarted) return;
  state.workersStarted = true;
  try {
    const boss = await getBoss();
    // One at a time: image decoding is memory-hungry.
    await boss.work<PhotoProcessJob>(PHOTO_PROCESS_QUEUE, { batchSize: 1, localConcurrency: 1 }, async ([job]) => {
      const { processPhoto } = await import("@/lib/photos/intake");
      await processPhoto(job.data.photoId);
    });
    // Retention (docs/legal.md). Scheduling is an upsert, so calling it on every start is fine; pg-boss queues one job per tick.
    await boss.schedule(RETENTION_QUEUE, RETENTION_CRON, null, { tz: "UTC" });
    await boss.work(RETENTION_QUEUE, { batchSize: 1, localConcurrency: 1 }, async () => {
      const { runRetention } = await import("./retention");
      await runRetention();
    });
  } catch (err) {
    state.workersStarted = false;
    throw err;
  }
}

export async function stopJobs(): Promise<void> {
  const boss = state.boss ? await state.boss.catch(() => undefined) : undefined;
  state.boss = undefined;
  state.workersStarted = false;
  await boss?.stop({ graceful: true, timeout: 10_000 });
}
