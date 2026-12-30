import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { PLAYER_SESSION_COOKIE } from "@/lib/player-auth/constants";
import { matchExists } from "@/lib/queries/cup";

export function hasAdminSessionCookie(request: NextRequest) {
  return Boolean(request.cookies.get(SESSION_COOKIE)?.value);
}

export function hasPlayerSessionCookie(request: NextRequest) {
  return Boolean(request.cookies.get(PLAYER_SESSION_COOKIE)?.value);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/partite/")) {
    const id = pathname.slice("/partite/".length).split("/").filter(Boolean)[0];
    if (!id) {
      return NextResponse.redirect(new URL("/#competizioni", request.url), 301);
    }
    try {
      const exists = await matchExists(id);
      if (!exists) {
        return NextResponse.redirect(new URL("/#competizioni", request.url), 301);
      }
    } catch {
      return NextResponse.next();
    }
    return NextResponse.next();
  }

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
  matcher: ["/admin/:path*", "/partite/:path*", "/area-giocatore/:path*"],
};
