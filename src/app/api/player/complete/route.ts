import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PLAYER_LOGIN_REQUEST_COOKIE } from "@/lib/player-auth/constants";
import { completePlayerLogin, playerAccountsGateEnabled } from "@/lib/player-auth/login";
import { autoMatchAfterVerify } from "@/lib/player-auth/links";
import { createPlayerSession } from "@/lib/player-auth/session";
import { getDb } from "@/db";
import { playerAccounts } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function POST(request: Request) {
  if (!playerAccountsGateEnabled()) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const jar = await cookies();
  const requestId = jar.get(PLAYER_LOGIN_REQUEST_COOKIE)?.value;
  if (!requestId) return NextResponse.json({ ok: false }, { status: 401 });
  const result = await completePlayerLogin(requestId);
  if (!result.ok) return NextResponse.json({ ok: false }, { status: 401 });
  await createPlayerSession(result.playerAccountId);
  const [account] = await getDb()
    .select()
    .from(playerAccounts)
    .where(eq(playerAccounts.id, result.playerAccountId))
    .limit(1);
  if (account?.emailVerifiedAt) {
    try {
      await autoMatchAfterVerify({ playerAccountId: account.id, email: account.email });
    } catch {
      // OTP fallback remains available
    }
  }
  jar.delete(PLAYER_LOGIN_REQUEST_COOKIE);
  return NextResponse.redirect(new URL("/area-giocatore", request.url));
}
