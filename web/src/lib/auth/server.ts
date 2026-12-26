import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { account, session, user, verification } from "@/db/schema";
import { sendMail } from "@/lib/mail";
import { resolveSignInTarget } from "./access";
import { mustAwaitDelivery } from "./delivery";
import { signInEmail } from "./emails";
import { assertAuthConfig } from "./config";
import { googleConfig } from "./google";
import { errorCode } from "@/lib/log";

const LINK_MINUTES = 15;
const google = googleConfig();

// Production refuses to boot with a weak secret or a non-https URL (a no-op in dev, tests and `next build`).
assertAuthConfig();

/**
 * better-auth endpoints this app does not use over HTTP. Google sign-in starts from our own server action
 * (`auth.api.signInSocial`), so "/sign-in/social" stays closed; only Google's return to /callback/google is open.
 */
const UNUSED_ENDPOINTS = [
  "/sign-up/email",
  "/sign-in/email",
  "/sign-in/social",
  "/request-password-reset",
  "/reset-password",
  "/reset-password/:token",
  "/change-password",
  "/change-email",
  "/update-user",
  "/update-session",
  "/delete-user",
  "/delete-user/callback",
  "/verify-email",
  "/send-verification-email",
  "/verify-password",
  "/link-social",
  "/unlink-account",
  "/list-accounts",
  "/account-info",
  "/get-access-token",
  "/refresh-token",
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
];

/**
 * Staff sign-in: a magic link or Google, no passwords, no public sign-up. Google only proves which email someone owns:
 * it signs in a staff row that already exists (an invite or the bootstrap admin) and never creates one.
 *
 * The magic-link endpoint answers `{ status: true }` for any address. Whether a link is actually
 * emailed is decided in `sendMagicLink` by the access rule, so the response never reveals who is staff.
 */
export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification } }),
  emailAndPassword: { enabled: false },
  ...(google ? { socialProviders: { google: { ...google, disableSignUp: true, prompt: "select_account" as const } } } : {}),
  account: {
    // Google must vouch for the email (it isn't in trustedProviders). Our side of the row needs no proof of its own:
    // only an admin can create one, there are no passwords, and an invited person has never signed in before.
    accountLinking: { enabled: true, requireLocalEmailVerified: false },
    updateAccountOnSignIn: false,
  },
  // Kept: /callback/google, /sign-in/magic-link, /magic-link/verify, /get-session, /sign-out (and /ok, /error).
  disabledPaths: UNUSED_ENDPOINTS,
  // Direct calls to the auth API (not via our sign-in form, which has its own per-IP/per-email
  // limits) are limited per client IP. On by default in production only; the IP is the first
  // X-Forwarded-For value, which Caddy sets (it doesn't trust client-supplied values).
  rateLimit: {
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/magic-link": { window: 600, max: 5 },
      "/magic-link/verify": { window: 600, max: 20 },
      "/callback/google": { window: 600, max: 20 },
    },
  },
  plugins: [
    magicLink({
      expiresIn: LINK_MINUTES * 60,
      storeToken: "hashed", // a database read must not yield usable sign-in links
      disableSignUp: true, // staff rows are created by invite or bootstrap, never by a sign-in
      async sendMagicLink({ email, url }) {
        const target = await resolveSignInTarget(email);
        if (!target) return;
        const sending = sendMail(signInEmail({ to: email, name: target.name, url, invited: target.invited, minutes: LINK_MINUTES }));
        // Staff invites await the send so the admin sees a failure (see delivery.ts).
        if (mustAwaitDelivery()) return sending;
        // Not awaited: the response time must not differ between staff and non-staff.
        void sending.catch((err: unknown) => console.error("[auth] failed to send sign-in email:", errorCode(err)));
      },
    }),
    nextCookies(), // keep last: lets server actions set/clear the session cookie
  ],
  databaseHooks: {
    account: {
      create: {
        // We never call Google on anyone's behalf, so its tokens are not kept.
        async before(newAccount) {
          return { data: { ...newAccount, accessToken: null, refreshToken: null, idToken: null } };
        },
      },
    },
    session: {
      create: {
        // Disabled (or removed) staff cannot get a session even with a valid link.
        async before(newSession) {
          const row = await db.query.user.findFirst({ where: eq(user.id, newSession.userId) });
          if (!row || row.status === "disabled") return false;
        },
        // First successful sign-in activates an invited account.
        async after(newSession) {
          await db.update(user).set({ status: "active" }).where(and(eq(user.id, newSession.userId), eq(user.status, "invited")));
        },
      },
    },
  },
});
