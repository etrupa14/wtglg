import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Email over SMTP: Mailpit locally (inbox at http://localhost:8025), Amazon SES SMTP in production.
 * Configured from SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASSWORD / MAIL_FROM.
 */
let transport: Transporter | undefined;

function getTransport(): Transporter {
  if (transport) return transport;
  const host = process.env.SMTP_HOST;
  if (!host) throw new Error("SMTP_HOST is not set.");
  const port = Number(process.env.SMTP_PORT ?? 587);
  const user = process.env.SMTP_USER;
  transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // 587 upgrades with STARTTLS when the server offers it
    auth: user ? { user, pass: process.env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transport;
}

export type Mail = { to: string; subject: string; text: string; html?: string };

export async function sendMail(mail: Mail) {
  const from = process.env.MAIL_FROM;
  if (!from) throw new Error("MAIL_FROM is not set.");
  await getTransport().sendMail({ from, ...mail });
}
