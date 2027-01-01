import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { PLAYER_SESSION_COOKIE } from "@/lib/player-auth/constants";

export function hasAdminSessionCookie(request: NextRequest) {
  return Boolean(request.cookies.get(SESSION_COOKIE)?.value);
}

export function hasPlayerSessionCookie(request: NextRequest) {
  return Boolean(request.cookies.get(PLAYER_SESSION_COOKIE)?.value);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/area-giocatore")) {
    if (pathname.startsWith("/area-giocatore/login")) {
      return NextResponse.next();
    }
    if (!hasPlayerSessionCookie(request)) {
      const loginUrl = new URL("/area-giocatore/login", request.url);
      loginUrl.searchParams.set("from", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  if (!pathname.startsWith("/admin")) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/admin/login")) {
    return NextResponse.next();
  }

  if (!hasAdminSessionCookie(request)) {
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/area-giocatore/:path*"],
};
