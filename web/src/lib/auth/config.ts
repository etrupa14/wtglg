type Env = Record<string, string | undefined>;

const MIN_SECRET_LENGTH = 32;
const PLACEHOLDER = /change-me|dev-only-secret|ci-only-secret/i;
const LOCAL_URL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/;

/**
 * Refuse to run a production server with a weak or placeholder auth configuration. Skipped outside
 * production and during `next build` (the build has no real secrets).
 *
 * A local URL (http://localhost, http://127.0.0.1) marks a local or CI run of the production build
 * (`npm run start` for e2e and health checks): there the known dev/CI placeholder secrets are
 * allowed, but a short secret still fails. Everywhere else the URL must be https and the secret a
 * real one.
 */
export function assertAuthConfig(env: Env = process.env): void {
  if (env.NODE_ENV !== "production" || env.NEXT_PHASE === "phase-production-build") return;
  const secret = env.BETTER_AUTH_SECRET ?? "";
  const url = env.BETTER_AUTH_URL ?? "";
  const local = LOCAL_URL.test(url);
  const problems: string[] = [];
  if (secret.length < MIN_SECRET_LENGTH) problems.push(`BETTER_AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  else if (!local && PLACEHOLDER.test(secret)) problems.push("BETTER_AUTH_SECRET is a placeholder value");
  if (!local && !url.startsWith("https://")) problems.push("BETTER_AUTH_URL must start with https://");
  if (problems.length) throw new Error(`Insecure auth configuration: ${problems.join("; ")}.`);
}
