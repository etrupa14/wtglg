import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

/** Browser-side helper. Sign-in itself runs through a server action; this is for client components that need the session. */
export const authClient = createAuthClient({ plugins: [magicLinkClient()] });
