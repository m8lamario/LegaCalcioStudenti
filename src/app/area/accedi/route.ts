import { NextResponse, type NextRequest } from "next/server";
import { AREA_COOKIE, areaCookieOptions, consumeAreaToken } from "@/lib/pass/holder";

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const session = token ? await consumeAreaToken(token) : null;
  if (!session) {
    return NextResponse.redirect(new URL("/area?link=scaduto", request.url), 303);
  }
  const response = NextResponse.redirect(new URL("/area", request.url), 303);
  response.cookies.set(AREA_COOKIE, session.token, areaCookieOptions(session.maxAgeSeconds));
  return response;
}
