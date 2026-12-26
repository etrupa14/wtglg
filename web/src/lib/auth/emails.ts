import "server-only";
import type { Mail } from "@/lib/mail";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The sign-in email; invited staff get a "you've been invited" wording on their first link. */
export function signInEmail(opts: { to: string; name: string; url: string; invited: boolean; minutes: number }): Mail {
  const subject = opts.invited ? "You're invited to the wtggrlg team" : "Your wtggrlg sign-in link";
  const lead = opts.invited
    ? "You've been invited to help add good places to wtggrlg. Use the button to sign in; it also activates your account."
    : "Use the button below to sign in to wtggrlg.";
  const expiry = `This link works once and expires in ${opts.minutes} minutes. If it has expired, ask for a new one on the sign-in page.`;
  const ignore = opts.invited ? "" : "If you didn't ask for this, you can ignore this email.";
  const text = `Hi ${opts.name},\n\n${lead}\n\n${opts.url}\n\n${expiry} ${ignore}`.trim();
  const html = `<p>Hi ${esc(opts.name)},</p><p>${esc(lead)}</p><p><a href="${esc(opts.url)}" style="display:inline-block;padding:12px 24px;background:#0b0b10;color:#fff;border-radius:999px;text-decoration:none;font-weight:600">Sign in</a></p><p style="color:#555">${esc(expiry)} ${esc(ignore)}</p>`;
  return { to: opts.to, subject, text, html };
}
