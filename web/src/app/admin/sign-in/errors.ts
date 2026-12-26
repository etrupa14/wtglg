/** What the sign-in page says for `?error=<code>` (set by better-auth or by our own action). */
export function signInError(code: string): string {
  switch (code) {
    case "signup_disabled":
      return "That Google account isn't on the team yet. If you were invited, pick the account with the same email.";
    case "access_denied":
      return "Google sign-in was cancelled. Try again when you're ready.";
    case "unable_to_create_session":
    case "failed_to_create_session":
      return "That account can't sign in. Ask an admin to check it.";
    case "account_not_linked":
    case "email_not_found":
      return "Google hasn't confirmed that account's email. Use a different account, or the email link below.";
    case "INVALID_TOKEN":
    case "EXPIRED_TOKEN":
    case "ATTEMPTS_EXCEEDED":
    case "new_user_signup_disabled":
      return "That sign-in link didn't work. Request a new one below.";
    default:
      return "That sign-in didn't work. Try again below.";
  }
}
