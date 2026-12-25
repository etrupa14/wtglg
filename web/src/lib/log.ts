/**
 * A log-safe label for an error: its `code` (nodemailer sets e.g. ECONNECTION, EAUTH, EENVELOPE) or
 * its name. Never the message: SMTP and validation messages often echo the recipient address.
 */
export function errorCode(err: unknown): string {
  if (typeof err === "object" && err !== null) {
    const { code, name } = err as { code?: unknown; name?: unknown };
    if (typeof code === "string" && code) return code;
    if (typeof name === "string" && name) return name;
  }
  return "unknown";
}
