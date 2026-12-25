import "server-only";

/**
 * Facebook Page auto-fill (add place, "Refetch from Facebook" on edit, "Fetch details from Facebook" on imports).
 * Off unless FACEBOOK_FETCH_ENABLED is exactly "true" (decision 2026-12-26: places are added by hand for now).
 * Checked on the server, both to hide the buttons and inside the actions; the fetch code stays in place.
 */
export function facebookFetchEnabled(): boolean {
  return process.env.FACEBOOK_FETCH_ENABLED === "true";
}

export const FACEBOOK_FETCH_OFF = "Filling in from Facebook is turned off. Type the details in.";
