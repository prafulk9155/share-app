import { NextResponse, type NextRequest } from "next/server";
import { sessionCookieName } from "@/lib/auth/cookie";

/**
 * Optimistic routing only (cookie presence). The real session check happens
 * server-side in the dashboard layout and in every API route.
 * API routes are deliberately not matched (no body buffering for uploads).
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const hasSession = request.cookies.has(sessionCookieName());
  const isAuthPage = pathname === "/login" || pathname === "/register";

  if (!isAuthPage && !hasSession) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  // A stale cookie is reported by the dashboard with ?session=expired — don't bounce back.
  if (isAuthPage && hasSession && searchParams.get("session") !== "expired") {
    return NextResponse.redirect(new URL("/chat", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/chat/:path*", "/feed", "/profile", "/settings/:path*", "/login", "/register"],
};
