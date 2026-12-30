import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { playerAccounts, playerSessions } from "@/db/schema";
import { hashToken, randomToken } from "@/lib/auth/crypto";
import { sessionCookieOptions } from "@/lib/auth/session";
import { PLAYER_SESSION_COOKIE, PLAYER_SESSION_TTL_MS } from "./constants";

export type PlayerSessionAccount = {
  id: string;
  email: string;
  emailVerifiedAt: Date | null;
};

export function playerSessionCookieOptions(maxAgeSeconds: number) {
  return sessionCookieOptions(maxAgeSeconds);
}

export async function createPlayerSession(playerAccountId: string) {
  const token = randomToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + PLAYER_SESSION_TTL_MS);
  await getDb().insert(playerSessions).values({ playerAccountId, tokenHash, expiresAt });
  const jar = await cookies();
  jar.set(
    PLAYER_SESSION_COOKIE,
    token,
    playerSessionCookieOptions(Math.floor(PLAYER_SESSION_TTL_MS / 1000)),
  );
  return token;
}

export async function destroyPlayerSession() {
  const jar = await cookies();
  const token = jar.get(PLAYER_SESSION_COOKIE)?.value;
  if (token) {
    await getDb().delete(playerSessions).where(eq(playerSessions.tokenHash, hashToken(token)));
  }
  jar.delete(PLAYER_SESSION_COOKIE);
}

export async function getCurrentPlayer(): Promise<PlayerSessionAccount | null> {
  const jar = await cookies();
  const token = jar.get(PLAYER_SESSION_COOKIE)?.value;
  if (!token) return null;
  const tokenHash = hashToken(token);
  const [row] = await getDb()
    .select({
      expiresAt: playerSessions.expiresAt,
      account: playerAccounts,
    })
    .from(playerSessions)
    .innerJoin(playerAccounts, eq(playerSessions.playerAccountId, playerAccounts.id))
    .where(and(eq(playerSessions.tokenHash, tokenHash), gt(playerSessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;
  return {
    id: row.account.id,
    email: row.account.email,
    emailVerifiedAt: row.account.emailVerifiedAt,
  };
}

export function adminCookieCannotUnlockPlayerArea(cookieName: string) {
  return cookieName !== PLAYER_SESSION_COOKIE;
}

export function playerCookieCannotUnlockAdmin(cookieName: string) {
  return cookieName !== "lcs_session";
}
