import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Optimistic gate only: sends visitors without a session cookie to the sign-in page before any
 * admin page renders. It cannot tell whether the session is still valid, so every admin layout,
 * page and server action re-checks on the server with requireStaff()/requireCan().
 */
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/admin/sign-in") return NextResponse.next();
  if (!getSessionCookie(request)) return NextResponse.redirect(new URL("/admin/sign-in", request.url));
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*"] };
