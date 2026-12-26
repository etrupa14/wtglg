import "server-only";

/** "Continue with Google" is offered only when both keys are set (see docs/domains/staff-access/configuration.md). */
export function googleConfig(env: Record<string, string | undefined> = process.env): { clientId: string; clientSecret: string } | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
