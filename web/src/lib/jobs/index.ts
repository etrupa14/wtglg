import "server-only";
import { PgBoss } from "pg-boss";

export const PHOTO_PROCESS_QUEUE = "photo.process";
export const RETENTION_QUEUE = "retention.purge";
/** Daily at 03:17 UTC (an off-minute, so it doesn't line up with other jobs on the hour). */
export const RETENTION_CRON = "17 3 * * *";
export type PhotoProcessJob = { photoId: string };
/** SEO refresh (src/lib/seo/job.ts): scores, landing-page membership, revalidation, IndexNow. */
export const SEO_REFRESH_QUEUE = "seo.refresh";
/** Nightly full refresh at 04:41 UTC: the safety net for anything an enqueue missed. */
export const SEO_REFRESH_CRON = "41 4 * * *";
export type SeoRefreshJob = { placeIds?: string[]; destinationIds?: string[]; all?: boolean };

type JobsGlobal = { boss?: Promise<PgBoss>; workersStarted?: boolean; seoQueueReady?: Promise<void>; seoWorker?: boolean };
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
        await createSeoQueue(boss);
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

const createSeoQueue = (boss: PgBoss) =>
  boss.createQueue(SEO_REFRESH_QUEUE, { retryLimit: 5, retryDelay: 30, retryBackoff: true, retryDelayMax: 900, expireInSeconds: 600 });

/**
 * A server started before the SEO queue existed (a long-running dev server picking up new code) has a pg-boss
 * instance without it: create the queue once per process before the first send, and register its worker if the
 * workers are running here without it.
 */
async function seoBoss(): Promise<PgBoss> {
  const boss = await getBoss();
  state.seoQueueReady ??= createSeoQueue(boss).catch((err) => {
    state.seoQueueReady = undefined;
    throw err;
  });
  await state.seoQueueReady;
  if (state.workersStarted && !state.seoWorker && process.env.NEXT_RUNTIME === "nodejs") await startSeoWorker(boss);
  return boss;
}

const seoJobsDisabled = () => jobsDisabled() || process.env.SEO_JOBS_DISABLED === "1";

async function startSeoWorker(boss: PgBoss) {
  if (state.seoWorker || seoJobsDisabled()) return;
  state.seoWorker = true;
  try {
    // One at a time: a refresh recomputes a whole city and must not race another refresh of the same city.
    await boss.work<SeoRefreshJob>(SEO_REFRESH_QUEUE, { batchSize: 1, localConcurrency: 1 }, async ([job]) => {
      const { runSeoRefresh } = await import("@/lib/seo/job");
      await runSeoRefresh(job.data);
    });
    await boss.schedule(SEO_REFRESH_QUEUE, SEO_REFRESH_CRON, { all: true } satisfies SeoRefreshJob, { tz: "UTC" });
  } catch (err) {
    state.seoWorker = false;
    throw err;
  }
}

/**
 * Queue an SEO refresh. Jobs for one place are de-duplicated while waiting (singletonKey), and started a few seconds
 * later so a burst of edits becomes one run. Never throws: the change that triggered it is already committed, and the
 * nightly run catches up. Off when JOBS_DISABLED=1 or SEO_JOBS_DISABLED=1 (the unit tests).
 */
export async function enqueueSeoRefresh(data: SeoRefreshJob): Promise<void> {
  if (seoJobsDisabled()) return;
  const placeIds = [...new Set(data.placeIds ?? [])];
  const destinationIds = [...new Set(data.destinationIds ?? [])];
  if (!data.all && !placeIds.length && !destinationIds.length) return;
  try {
    const boss = await seoBoss();
    const key = data.all ? "all" : [...placeIds.map((id) => `p:${id}`), ...destinationIds.map((id) => `d:${id}`)].sort().join(",").slice(0, 500);
    await boss.send(SEO_REFRESH_QUEUE, { ...(data.all ? { all: true } : {}), placeIds, destinationIds } satisfies SeoRefreshJob, { singletonKey: key, startAfter: 3 });
  } catch (err) {
    console.error("[jobs] could not queue the SEO refresh:", err instanceof Error ? err.name : "error");
  }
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
    await startSeoWorker(boss);
  } catch (err) {
    state.workersStarted = false;
    throw err;
  }
}

export async function stopJobs(): Promise<void> {
  const boss = state.boss ? await state.boss.catch(() => undefined) : undefined;
  state.boss = undefined;
  state.workersStarted = false;
  state.seoWorker = false;
  state.seoQueueReady = undefined;
  await boss?.stop({ graceful: true, timeout: 10_000 });
}
