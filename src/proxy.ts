// Proxy (called "middleware" before Next.js 16) runs before each matching request.
// This is only a fast first check: no session cookie means "go to /login".
// It does not prove the cookie is valid. The real checks are the helpers in
// src/server/access.ts, which every page and action calls.
import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/org/:path*", "/my/:path*", "/orgs"],
};
