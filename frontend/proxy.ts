import { NextResponse, type NextRequest } from "next/server";

import { ownerExists, sessionFromHeaders } from "@/lib/auth";

/**
 * First enforcement layer (docs/production.md section 4). Everything not on the allow-list needs a valid session:
 * pages redirect to /login?next=..., /api/* answers 401 JSON. Server actions and route handlers check again
 * themselves (lib/auth-guard.ts); this is not the only check.
 */

const PUBLIC_EXACT = new Set(["/", "/login", "/setup", "/icon.svg", "/favicon.ico", "/robots.txt"]);
const PUBLIC_PREFIXES = ["/frames/", "/landing/", "/_next/", "/api/auth/"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT.has(pathname) || PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/login" || pathname === "/setup") {
    const exists = await ownerExists().catch(() => true);
    if (pathname === "/setup" && exists) return NextResponse.redirect(new URL("/login", request.url));
    if (pathname === "/login" && !exists) return NextResponse.redirect(new URL("/setup", request.url));
    return NextResponse.next();
  }
  if (isPublicPath(pathname)) return NextResponse.next();

  if (await sessionFromHeaders(request.headers)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Sign in to continue.", details: null } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(login);
}

export const config = {
  // Static build output is skipped here for speed; everything else goes through the checks above.
  matcher: ["/((?!_next/static|_next/image).*)"],
};