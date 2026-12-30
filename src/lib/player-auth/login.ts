import { and, eq, gte, sql } from "drizzle-orm";
import { Resend } from "resend";
import { getDb } from "@/db";
import { playerAccounts, playerLoginRequests } from "@/db/schema";
import { hashToken, randomToken } from "@/lib/auth/crypto";
import { consumeRateLimit } from "@/lib/auth/rate-limit";
import { getAppUrl } from "@/lib/env";
import { isPlayerAccountsEnabled } from "@/lib/integrations/flags";
import {
  GENERIC_PLAYER_LOGIN_OK,
  PLAYER_LOGIN_EMAIL_LIMIT,
  PLAYER_LOGIN_IP_LIMIT,
  PLAYER_LOGIN_TTL_MS,
  PLAYER_LOGIN_WINDOW_MS,
} from "./constants";

export function playerAccountsGateEnabled() {
  return isPlayerAccountsEnabled();
}

export async function countRecentPlayerLoginRequests(input: { email?: string; ip?: string }) {
  const since = new Date(Date.now() - PLAYER_LOGIN_WINDOW_MS);
  if (input.email) {
    const [row] = await getDb()
      .select({ count: sql<number>`count(*)::int` })
      .from(playerLoginRequests)
      .where(and(eq(playerLoginRequests.email, input.email), gte(playerLoginRequests.createdAt, since)));
    return Number(row?.count ?? 0);
  }
  if (input.ip) {
    const [row] = await getDb()
      .select({ count: sql<number>`count(*)::int` })
      .from(playerLoginRequests)
      .where(and(eq(playerLoginRequests.ip, input.ip), gte(playerLoginRequests.createdAt, since)));
    return Number(row?.count ?? 0);
  }
  return 0;
}

export async function requestPlayerMagicLink(emailRaw: string, ip: string) {
  const email = emailRaw.trim().toLowerCase();
  if (!email.includes("@")) {
    return { ok: true as const, message: GENERIC_PLAYER_LOGIN_OK, requestId: null as string | null };
  }

  const memoryOk =
    consumeRateLimit(`player-ip:${ip}`, PLAYER_LOGIN_IP_LIMIT, PLAYER_LOGIN_WINDOW_MS) &&
    consumeRateLimit(`player-email:${email}`, PLAYER_LOGIN_EMAIL_LIMIT, PLAYER_LOGIN_WINDOW_MS);
  if (!memoryOk) {
    return { ok: true as const, message: GENERIC_PLAYER_LOGIN_OK, requestId: null as string | null };
  }

  const [emailCount, ipCount] = await Promise.all([
    countRecentPlayerLoginRequests({ email }),
    countRecentPlayerLoginRequests({ ip }),
  ]);
  if (emailCount >= PLAYER_LOGIN_EMAIL_LIMIT || ipCount >= PLAYER_LOGIN_IP_LIMIT) {
    return { ok: true as const, message: GENERIC_PLAYER_LOGIN_OK, requestId: null as string | null };
  }

  let [account] = await getDb()
    .select()
    .from(playerAccounts)
    .where(eq(playerAccounts.email, email))
    .limit(1);
  if (!account) {
    const [created] = await getDb()
      .insert(playerAccounts)
      .values({ email })
      .onConflictDoNothing()
      .returning();
    account = created;
    if (!account) {
      const [again] = await getDb()
        .select()
        .from(playerAccounts)
        .where(eq(playerAccounts.email, email))
        .limit(1);
      account = again;
    }
  }
  if (!account) {
    return { ok: true as const, message: GENERIC_PLAYER_LOGIN_OK, requestId: crypto.randomUUID() };
  }

  const token = randomToken();
  const tokenHash = hashToken(token);
  const [request] = await getDb()
    .insert(playerLoginRequests)
    .values({
      playerAccountId: account.id,
      email,
      tokenHash,
      status: "pending",
      ip,
      expiresAt: new Date(Date.now() + PLAYER_LOGIN_TTL_MS),
    })
    .returning({ id: playerLoginRequests.id });

  const confirmUrl = `${getAppUrl()}/area-giocatore/login/confirm?token=${encodeURIComponent(token)}`;
  await sendPlayerLoginEmail(email, confirmUrl);
  return { ok: true as const, message: GENERIC_PLAYER_LOGIN_OK, requestId: request.id };
}

export async function confirmPlayerLoginToken(token: string) {
  const tokenHash = hashToken(token);
  const [request] = await getDb()
    .select()
    .from(playerLoginRequests)
    .where(eq(playerLoginRequests.tokenHash, tokenHash))
    .limit(1);
  if (!request) return { ok: false as const, reason: "invalid" };
  if (request.status !== "pending" || request.expiresAt.getTime() < Date.now()) {
    return { ok: false as const, reason: request.status === "pending" ? "expired" : "used" };
  }
  await getDb()
    .update(playerLoginRequests)
    .set({ status: "confirmed", confirmedAt: new Date() })
    .where(and(eq(playerLoginRequests.id, request.id), eq(playerLoginRequests.status, "pending")));
  await getDb()
    .update(playerAccounts)
    .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
    .where(eq(playerAccounts.id, request.playerAccountId));
  return { ok: true as const, playerAccountId: request.playerAccountId };
}

export async function getPlayerLoginRequestStatus(requestId: string) {
  const [request] = await getDb()
    .select({ status: playerLoginRequests.status, expiresAt: playerLoginRequests.expiresAt })
    .from(playerLoginRequests)
    .where(eq(playerLoginRequests.id, requestId))
    .limit(1);
  if (!request) return { status: "unknown" as const };
  if (request.status === "pending" && request.expiresAt.getTime() < Date.now()) {
    return { status: "expired" as const };
  }
  return { status: request.status };
}

export async function completePlayerLogin(requestId: string) {
  const [request] = await getDb()
    .select()
    .from(playerLoginRequests)
    .where(eq(playerLoginRequests.id, requestId))
    .limit(1);
  if (!request || request.status !== "confirmed") return { ok: false as const };
  const updated = await getDb()
    .update(playerLoginRequests)
    .set({ status: "used", usedAt: new Date() })
    .where(and(eq(playerLoginRequests.id, request.id), eq(playerLoginRequests.status, "confirmed")))
    .returning({ id: playerLoginRequests.id });
  if (updated.length === 0) return { ok: false as const };
  return { ok: true as const, playerAccountId: request.playerAccountId };
}

async function sendPlayerLoginEmail(email: string, confirmUrl: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.info("[player-auth] Magic link requested (dev fallback, email omitted)");
    console.info(`[player-auth] confirm path=/area-giocatore/login/confirm token-present=${confirmUrl.includes("token=")}`);
    return;
  }
  const resend = new Resend(apiKey);
  const from = process.env.AUTH_FROM_EMAIL ?? "Lega Calcio Studenti <onboarding@resend.dev>";
  await resend.emails.send({
    from,
    to: email,
    subject: "Accesso all'area giocatore LCS",
    html: `<p>Conferma l'accesso all'area giocatore aprendo questo link (valido 10 minuti):</p><p><a href="${confirmUrl}">${confirmUrl}</a></p>`,
  });
}
