import { cookies } from "next/headers";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { holderLoginTokens, holderSessions } from "@/db/schema";
import { hashToken, randomToken } from "@/lib/auth/crypto";
import { consumeRateLimit } from "@/lib/auth/rate-limit";
import { getAppUrl } from "@/lib/env";
import { sendAreaLinkEmail } from "@/lib/pass/email";

/** Il cookie del titolare vale solo sotto /area: il resto del sito non lo riceve. */
export const AREA_COOKIE = "lcs_area";
export const AREA_PATH = "/area";
const LINK_TTL_MS = 30 * 60 * 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LINK_WINDOW_MS = 15 * 60 * 1000;

export function areaCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: AREA_PATH,
    maxAge: maxAgeSeconds,
  };
}

/** Risponde sempre allo stesso modo, così l'area non rivela quali email hanno un pass. */
export async function requestAreaLink(emailRaw: string, ip: string) {
  const email = emailRaw.trim().toLowerCase();
  if (
    !consumeRateLimit(`area-ip:${ip}`, 10, LINK_WINDOW_MS) ||
    !consumeRateLimit(`area-email:${email}`, 3, LINK_WINDOW_MS)
  ) {
    return;
  }
  const token = randomToken();
  await getDb()
    .insert(holderLoginTokens)
    .values({ email, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LINK_TTL_MS) });
  await sendAreaLinkEmail({
    to: email,
    link: `${getAppUrl()}/area/accedi?token=${encodeURIComponent(token)}`,
  });
}

export async function consumeAreaToken(token: string) {
  const [used] = await getDb()
    .update(holderLoginTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(holderLoginTokens.tokenHash, hashToken(token)),
        isNull(holderLoginTokens.usedAt),
        gt(holderLoginTokens.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!used) return null;

  const sessionToken = randomToken();
  await getDb()
    .insert(holderSessions)
    .values({
      email: used.email,
      tokenHash: hashToken(sessionToken),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });
  return { token: sessionToken, maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000) };
}

export async function getAreaEmail() {
  const token = (await cookies()).get(AREA_COOKIE)?.value;
  if (!token) return null;
  const [session] = await getDb()
    .select({ email: holderSessions.email })
    .from(holderSessions)
    .where(and(eq(holderSessions.tokenHash, hashToken(token)), gt(holderSessions.expiresAt, new Date())))
    .limit(1);
  return session?.email ?? null;
}

export async function endAreaSession(token: string | undefined) {
  if (!token) return;
  await getDb().delete(holderSessions).where(eq(holderSessions.tokenHash, hashToken(token)));
}
