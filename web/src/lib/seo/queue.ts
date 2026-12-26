import "server-only";

/** Where the place, photo, invite and neighbourhood services queue the SEO job. See src/lib/jobs and ./job.ts. */
export { enqueueSeoRefresh, type SeoRefreshJob } from "../jobs";
