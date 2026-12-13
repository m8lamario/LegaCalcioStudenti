import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { competitions, passes, passOffers, ticketDays } from "@/db/schema";
import { getAppUrl } from "@/lib/env";
import { romeDayBounds } from "@/lib/live/rome-day";
import { generatePassCode } from "@/lib/pass/code";
import { sendPassEmail } from "@/lib/pass/email";
import { entryVerdict, type EntryVerdict } from "@/lib/pass/pricing";
import { buildWalletSaveUrl } from "@/lib/pass/wallet";

export type PassRow = typeof passes.$inferSelect;

async function uniqueCode() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generatePassCode();
    const [taken] = await getDb()
      .select({ id: passes.id })
      .from(passes)
      .where(eq(passes.code, code))
      .limit(1);
    if (!taken) return code;
  }
  throw new Error("Impossibile generare un codice pass univoco.");
}

export function passPrintUrl(code: string) {
  return `${getAppUrl()}/pass/${code}`;
}

export function areaUrl() {
  return `${getAppUrl()}/area`;
}

async function loadOffer(competitionId: string) {
  const [offer] = await getDb()
    .select()
    .from(passOffers)
    .where(eq(passOffers.competitionId, competitionId))
    .limit(1);
  return offer ?? null;
}

async function loadCompetition(competitionId: string) {
  const [competition] = await getDb()
    .select()
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);
  return competition ?? null;
}

/** Wallet e email partono uguali per l'acquisto online e per l'emissione in cassa. */
export async function deliverPass(pass: PassRow) {
  const [competition, offer] = await Promise.all([
    loadCompetition(pass.competitionId),
    loadOffer(pass.competitionId),
  ]);
  if (!competition) return { ok: false as const, walletUrl: null };

  let walletUrl = pass.walletUrl;
  if (!walletUrl) {
    walletUrl = buildWalletSaveUrl({
      code: pass.code,
      holderName: pass.holderName,
      competition: { slug: competition.slug, name: competition.name, logo: competition.logo },
      capCents: offer?.capPriceCents ?? null,
    });
    if (walletUrl) {
      await getDb().update(passes).set({ walletUrl }).where(eq(passes.id, pass.id));
    }
  }

  const sent = await sendPassEmail({
    to: pass.email,
    holderName: pass.holderName,
    competitionName: competition.name,
    printUrl: passPrintUrl(pass.code),
    walletUrl,
    areaUrl: areaUrl(),
  });
  return { ok: sent.ok, walletUrl };
}

export async function createPendingPass({
  competitionId,
  holderName,
  email,
  priceCents,
}: {
  competitionId: string;
  holderName: string;
  email: string;
  priceCents: number;
}) {
  const [created] = await getDb()
    .insert(passes)
    .values({
      code: await uniqueCode(),
      competitionId,
      holderName,
      email: email.toLowerCase(),
      priceCents,
      origin: "online",
      status: "pending",
    })
    .returning();
  return created;
}

export async function issueStaffPass({
  competitionId,
  holderName,
  email,
  userId,
}: {
  competitionId: string;
  holderName: string;
  email: string;
  userId: string;
}) {
  const offer = await loadOffer(competitionId);
  const [created] = await getDb()
    .insert(passes)
    .values({
      code: await uniqueCode(),
      competitionId,
      holderName,
      email: email.toLowerCase(),
      priceCents: offer?.priceCents ?? null,
      origin: "staff",
      status: "active",
      issuedBy: userId,
      activatedAt: new Date(),
    })
    .returning();
  const delivery = await deliverPass(created);
  return { pass: { ...created, walletUrl: delivery.walletUrl }, emailSent: delivery.ok };
}

/**
 * Da `pending` ad `active` una volta sola: webhook e pagina di ritorno possono
 * arrivare in qualunque ordine, l'email parte solo dal primo.
 */
export async function activatePass(passId: string, stripeSessionId: string) {
  const [updated] = await getDb()
    .update(passes)
    .set({ status: "active", activatedAt: new Date(), stripeSessionId })
    .where(and(eq(passes.id, passId), eq(passes.status, "pending")))
    .returning();
  if (updated) {
    const delivery = await deliverPass(updated);
    return { ...updated, walletUrl: delivery.walletUrl };
  }
  const [current] = await getDb().select().from(passes).where(eq(passes.id, passId)).limit(1);
  return current ?? null;
}

export async function attachStripeSession(passId: string, stripeSessionId: string) {
  await getDb().update(passes).set({ stripeSessionId }).where(eq(passes.id, passId));
}

export async function closePass(passId: string, status: "revoked" | "refunded") {
  const [updated] = await getDb()
    .update(passes)
    .set({ status, closedAt: new Date() })
    .where(eq(passes.id, passId))
    .returning();
  return updated ?? null;
}

export async function findPass(passId: string) {
  const [row] = await getDb().select().from(passes).where(eq(passes.id, passId)).limit(1);
  return row ?? null;
}

export async function findPassByCode(code: string) {
  const [row] = await getDb()
    .select({ pass: passes, competition: competitions })
    .from(passes)
    .innerJoin(competitions, eq(passes.competitionId, competitions.id))
    .where(eq(passes.code, code))
    .limit(1);
  return row ?? null;
}

export async function activePassesForEmail(email: string) {
  return getDb()
    .select({ pass: passes, competition: competitions, offer: passOffers })
    .from(passes)
    .innerJoin(competitions, eq(passes.competitionId, competitions.id))
    .leftJoin(passOffers, eq(passOffers.competitionId, passes.competitionId))
    .where(and(eq(passes.email, email.toLowerCase()), eq(passes.status, "active")))
    .orderBy(desc(passes.activatedAt));
}

export type GateCheck = {
  verdict: EntryVerdict;
  holderName: string | null;
  competitionName: string | null;
  phaseLabel: string | null;
  cityId: string | null;
};

/** Cosa fare al cancello stasera (data di Roma). */
export async function gateCheck(code: string, nowMs = Date.now()): Promise<GateCheck> {
  const found = await findPassByCode(code);
  if (!found) {
    return {
      verdict: entryVerdict({ status: null, day: null, capCents: null }),
      holderName: null,
      competitionName: null,
      phaseLabel: null,
      cityId: null,
    };
  }
  const { day: today } = romeDayBounds(nowMs);
  const [[day], offer] = await Promise.all([
    getDb()
      .select()
      .from(ticketDays)
      .where(and(eq(ticketDays.competitionId, found.pass.competitionId), eq(ticketDays.day, today)))
      .limit(1),
    loadOffer(found.pass.competitionId),
  ]);
  return {
    verdict: entryVerdict({
      status: found.pass.status,
      day: day ? { phase: day.phase, priceCents: day.priceCents } : null,
      capCents: offer?.capPriceCents ?? null,
    }),
    holderName: found.pass.holderName,
    competitionName: found.competition.name,
    phaseLabel: day?.label ?? null,
    cityId: found.competition.cityId,
  };
}
