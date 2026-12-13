"use server";

import { refresh } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { competitions, passOffers, passes, ticketDays } from "@/db/schema";
import { writeAudit } from "@/lib/admin/audit";
import { revalidateCupById } from "@/lib/admin/revalidate";
import { assertCityAccess, assertContentAccess, requireUser } from "@/lib/auth/guards";
import { formatPassCode, isPassCodeShape, normalizePassCode } from "@/lib/pass/code";
import { parseEuroToCents, TICKET_PHASES, type EntryVerdict } from "@/lib/pass/pricing";
import { closePass, deliverPass, gateCheck, issueStaffPass } from "@/lib/pass/store";

function formString(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

async function competitionFor(user: Awaited<ReturnType<typeof requireUser>>, competitionId: string) {
  const id = z.string().uuid().parse(competitionId);
  const [competition] = await getDb()
    .select()
    .from(competitions)
    .where(eq(competitions.id, id))
    .limit(1);
  if (!competition) throw new Error("Coppa non trovata.");
  assertContentAccess(user, competition.cityId);
  return competition;
}

export async function saveTicketDay(form: FormData) {
  const user = await requireUser();
  const competition = await competitionFor(user, formString(form, "competitionId"));
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data non valida.").parse(formString(form, "day"));
  const phase = z.enum(TICKET_PHASES).parse(formString(form, "phase"));
  const priceCents = parseEuroToCents(formString(form, "price"));
  if (priceCents == null) throw new Error("Prezzo non valido.");
  const label = formString(form, "label") || null;

  await getDb()
    .insert(ticketDays)
    .values({ competitionId: competition.id, day, phase, priceCents, label })
    .onConflictDoUpdate({
      target: [ticketDays.competitionId, ticketDays.day],
      set: { phase, priceCents, label },
    });
  await writeAudit({
    userId: user.id,
    action: "update",
    entity: "ticket_days",
    entityId: `${competition.id}:${day}`,
    summary: `Giornata a listino ${day} per ${competition.name}`,
  });
  await revalidateCupById(competition.id);
  refresh();
}

export async function deleteTicketDay(form: FormData) {
  const user = await requireUser();
  const competition = await competitionFor(user, formString(form, "competitionId"));
  const id = z.string().uuid().parse(formString(form, "id"));
  await getDb()
    .delete(ticketDays)
    .where(and(eq(ticketDays.id, id), eq(ticketDays.competitionId, competition.id)));
  await writeAudit({
    userId: user.id,
    action: "delete",
    entity: "ticket_days",
    entityId: id,
    summary: `Tolta una giornata dal listino di ${competition.name}`,
  });
  await revalidateCupById(competition.id);
  refresh();
}

export async function savePassOffer(form: FormData) {
  const user = await requireUser();
  const competition = await competitionFor(user, formString(form, "competitionId"));
  const priceCents = parseEuroToCents(formString(form, "price"));
  if (priceCents == null || priceCents <= 0) throw new Error("Prezzo del pass non valido.");
  const capRaw = formString(form, "cap");
  const capPriceCents = capRaw ? parseEuroToCents(capRaw) : null;
  if (capRaw && capPriceCents == null) throw new Error("Tetto non valido.");
  const saleEndsOn = formString(form, "saleEndsOn") || null;
  const values = {
    active: form.get("active") === "on",
    priceCents,
    capPriceCents,
    saleEndsOn,
    updatedAt: new Date(),
  };
  await getDb()
    .insert(passOffers)
    .values({ competitionId: competition.id, ...values })
    .onConflictDoUpdate({ target: passOffers.competitionId, set: values });
  await writeAudit({
    userId: user.id,
    action: "update",
    entity: "pass_offers",
    entityId: competition.id,
    summary: `Offerta pass ${values.active ? "attiva" : "spenta"} per ${competition.name}`,
  });
  await revalidateCupById(competition.id);
  refresh();
}

export type IssueState =
  | { status: "idle" }
  | { status: "error"; message: string; holderName: string; email: string }
  | { status: "done"; code: string; printPath: string; holderName: string; emailSent: boolean };

const issueSchema = z.object({
  holderName: z.string().trim().min(2, "Scrivi nome e cognome.").max(120),
  email: z.email("Email non valida.").max(254),
});

export async function issuePassAtDesk(_prev: IssueState, form: FormData): Promise<IssueState> {
  const user = await requireUser();
  const holderName = formString(form, "holderName");
  const email = formString(form, "email");
  try {
    const competition = await competitionFor(user, formString(form, "competitionId"));
    const parsed = issueSchema.safeParse({ holderName, email });
    if (!parsed.success) {
      return {
        status: "error",
        message: parsed.error.issues[0]?.message ?? "Controlla i campi.",
        holderName,
        email,
      };
    }
    const { pass, emailSent } = await issueStaffPass({
      competitionId: competition.id,
      holderName: parsed.data.holderName,
      email: parsed.data.email,
      userId: user.id,
    });
    await writeAudit({
      userId: user.id,
      action: "create",
      entity: "passes",
      entityId: pass.id,
      summary: `Pass emesso in cassa a ${pass.holderName} (${competition.name})`,
    });
    refresh();
    return {
      status: "done",
      code: formatPassCode(pass.code),
      printPath: `/pass/${pass.code}`,
      holderName: pass.holderName,
      emailSent,
    };
  } catch (error) {
    return {
      status: "error",
      message: error instanceof Error ? error.message : "Emissione non riuscita.",
      holderName,
      email,
    };
  }
}

async function passFor(user: Awaited<ReturnType<typeof requireUser>>, passId: string) {
  const id = z.string().uuid().parse(passId);
  const [row] = await getDb()
    .select({ pass: passes, competition: competitions })
    .from(passes)
    .innerJoin(competitions, eq(passes.competitionId, competitions.id))
    .where(eq(passes.id, id))
    .limit(1);
  if (!row) throw new Error("Pass non trovato.");
  assertContentAccess(user, row.competition.cityId);
  return row;
}

export async function resendPass(form: FormData) {
  const user = await requireUser();
  const { pass, competition } = await passFor(user, formString(form, "passId"));
  if (pass.status !== "active") throw new Error("Si reinvia solo un pass attivo.");
  await deliverPass(pass);
  await writeAudit({
    userId: user.id,
    action: "update",
    entity: "passes",
    entityId: pass.id,
    summary: `Reinviato il pass di ${pass.holderName} (${competition.name})`,
  });
  refresh();
}

export async function revokePass(form: FormData) {
  const user = await requireUser();
  const { pass, competition } = await passFor(user, formString(form, "passId"));
  await closePass(pass.id, "revoked");
  await writeAudit({
    userId: user.id,
    action: "update",
    entity: "passes",
    entityId: pass.id,
    summary: `Revocato il pass di ${pass.holderName} (${competition.name})`,
  });
  refresh();
}

export type GateState =
  | { status: "idle" }
  | {
      status: "checked";
      code: string;
      verdict: EntryVerdict;
      holderName: string | null;
      competitionName: string | null;
      phaseLabel: string | null;
      checkedAt: number;
    };

export async function checkPassAtGate(_prev: GateState, form: FormData): Promise<GateState> {
  const user = await requireUser();
  const code = normalizePassCode(formString(form, "code"));
  const checkedAt = Date.now();
  if (!isPassCodeShape(code)) {
    return {
      status: "checked",
      code: formatPassCode(code),
      verdict: { kind: "invalid", reason: "unknown" },
      holderName: null,
      competitionName: null,
      phaseLabel: null,
      checkedAt,
    };
  }
  const result = await gateCheck(code, checkedAt);
  let verdict = result.verdict;
  if (result.competitionName) {
    try {
      assertCityAccess(user, result.cityId);
    } catch {
      verdict = { kind: "invalid", reason: "other-city" };
    }
  }
  return {
    status: "checked",
    code: formatPassCode(code),
    verdict,
    holderName: verdict.kind === "invalid" && verdict.reason === "other-city" ? null : result.holderName,
    competitionName: result.competitionName,
    phaseLabel: result.phaseLabel,
    checkedAt,
  };
}
