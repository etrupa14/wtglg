// Load web/.env for tests (DATABASE_URL, S3_*, ...). CI sets these in the environment instead.
try {
  process.loadEnvFile(".env");
} catch {
  // no .env file
}
