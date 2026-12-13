import { NextResponse, type NextRequest } from "next/server";
import { AREA_COOKIE, AREA_PATH, endAreaSession } from "@/lib/pass/holder";

export async function POST(request: NextRequest) {
  await endAreaSession(request.cookies.get(AREA_COOKIE)?.value);
  const response = NextResponse.redirect(new URL("/area", request.url), 303);
  response.cookies.set(AREA_COOKIE, "", { path: AREA_PATH, maxAge: 0 });
  return response;
}
