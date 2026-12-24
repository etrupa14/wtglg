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

const LINK_MINUTES = 15;

/**
 * Staff sign-in: magic link only, no passwords, no public sign-up.
 *
 * The magic-link endpoint answers `{ status: true }` for any address. Whether a link is actually
 * emailed is decided in `sendMagicLink` by the access rule, so the response never reveals who is staff.
 */
export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification } }),
  emailAndPassword: { enabled: false },
  plugins: [
    magicLink({
      expiresIn: LINK_MINUTES * 60,
      disableSignUp: true, // staff rows are created by invite or bootstrap, never by a sign-in
      async sendMagicLink({ email, url }) {
        const target = await resolveSignInTarget(email);
        if (!target) return;
        const sending = sendMail(signInEmail({ to: email, name: target.name, url, invited: target.invited, minutes: LINK_MINUTES }));
        // Staff invites await the send so the admin sees a failure (see delivery.ts).
        if (mustAwaitDelivery()) return sending;
        // Not awaited: the response time must not differ between staff and non-staff.
        void sending.catch((err: unknown) => console.error("[auth] failed to send sign-in email:", err instanceof Error ? err.message : err));
      },
    }),
    nextCookies(), // keep last: lets server actions set/clear the session cookie
  ],
  databaseHooks: {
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
