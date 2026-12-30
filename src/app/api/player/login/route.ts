import { NextResponse } from "next/server";
import { PLAYER_LOGIN_REQUEST_COOKIE, PLAYER_LOGIN_TTL_MS } from "@/lib/player-auth/constants";
import { playerAccountsGateEnabled, requestPlayerMagicLink } from "@/lib/player-auth/login";
import { playerSessionCookieOptions } from "@/lib/player-auth/session";

export async function POST(request: Request) {
  if (!playerAccountsGateEnabled()) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "unknown";
  const result = await requestPlayerMagicLink(email, ip);
  const response = NextResponse.redirect(new URL("/area-giocatore/login?sent=1", request.url));
  if (result.requestId) {
    response.cookies.set(
      PLAYER_LOGIN_REQUEST_COOKIE,
      result.requestId,
      playerSessionCookieOptions(Math.floor(PLAYER_LOGIN_TTL_MS / 1000)),
    );
  }
  return response;
}
