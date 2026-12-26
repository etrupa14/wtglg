// Load web/.env for tests (DATABASE_URL, S3_*, ...). CI sets these in the environment instead.
try {
  process.loadEnvFile(".env");
} catch {
  // no .env file
}

// Tests never queue the SEO refresh into the local pg-boss (src/lib/seo/job.test.ts runs the job directly).
process.env.SEO_JOBS_DISABLED = "1";
