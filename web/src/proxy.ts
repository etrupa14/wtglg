import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { createTrafficLimiter, trafficKey } from "@/lib/traffic-limit";

const traffic = createTrafficLimiter();

/**
 * Runs before every request, static files included (no `matcher` on purpose: files cost transfer too).
 *
 * 1. Caps requests per address (see traffic-limit.ts).
 * 2. Admin gate, optimistic only: sends visitors without a session cookie to the sign-in page before any
 *    admin page renders. It cannot tell whether the session is still valid, so every admin layout,
 *    page and server action re-checks on the server with requireStaff()/requireCan().
 */
export function proxy(request: NextRequest) {
  const key = trafficKey(request.headers);
  const wait = key ? traffic.hit(key) : 0;
  if (wait) {
    return new NextResponse("Too many requests. Please wait a little and try again.", {
      status: 429,
      headers: { "Retry-After": String(wait), "Cache-Control": "no-store" },
    });
  }

  const { pathname } = request.nextUrl;
  if ((pathname === "/admin" || pathname.startsWith("/admin/")) && pathname !== "/admin/sign-in" && !getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/admin/sign-in", request.url));
  }
  return NextResponse.next();
}
