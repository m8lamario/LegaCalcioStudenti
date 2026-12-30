import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PLAYER_LOGIN_REQUEST_COOKIE } from "@/lib/player-auth/constants";
import { getPlayerLoginRequestStatus, playerAccountsGateEnabled } from "@/lib/player-auth/login";

export async function GET() {
  if (!playerAccountsGateEnabled()) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const jar = await cookies();
  const requestId = jar.get(PLAYER_LOGIN_REQUEST_COOKIE)?.value;
  if (!requestId) return NextResponse.json({ status: "unknown" });
  return NextResponse.json(await getPlayerLoginRequestStatus(requestId));
}
