"use server";

import { eq } from "drizzle-orm";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import {
  competitions,
  matchdayWindows,
  matchdays,
  matches,
  phases,
  venues,
} from "@/db/schema";
import { writeAudit } from "@/lib/admin/audit";
import {
  MATCHDAY_ADMIN_PATH,
  matchdayErrorRedirectPath,
} from "@/lib/admin/matchday-errors";
import { revalidateCupById } from "@/lib/admin/revalidate";
import { canAssignMatchToMatchday, canManageMatchdays } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/guards";
import { deliverDueOutbox } from "@/lib/integrations/deliver";
import { enqueueMatchdaySync } from "@/lib/integrations/enqueue";
import { assignMatchThenEnqueue } from "@/lib/matchdays/assign";
import { parseRomeDateTime } from "@/lib/matchdays/iso";
import { MatchdayPayloadError, buildLcsPassMatchdayPayload, sendableWindows } from "@/lib/matchdays/payload";
import {
  accessPolicyFromPhaseKind,
  allowedMatchdayTransitions,
  lcsPassDispatchAction,
  type MatchdayStatusDb,
  type PhaseKind,
  type WindowStatusDb,
} from "@/lib/matchdays/policy";

function formString(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

async function loadCompetition(competitionId: string) {
  const [row] = await getDb().select().from(competitions).where(eq(competitions.id, competitionId)).limit(1);
  if (!row) throw new Error("Coppa non trovata.");
  return row;
}

function assertCanManage(user: { role: "admin" | "staff_citta" | "refertista"; cityIds: string[] }, cityId: string | null) {
  if (!canManageMatchdays(user, cityId)) {
    throw new Error("Non hai i permessi per le giornate di questa città.");
  }
}

type Executor = {
  insert: ReturnType<typeof getDb>["insert"];
  update: ReturnType<typeof getDb>["update"];
  select: ReturnType<typeof getDb>["select"];
  delete: ReturnType<typeof getDb>["delete"];
};

async function runGiornateAction(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    unstable_rethrow(error);
    redirect(matchdayErrorRedirectPath(error));
  }
  redirect(MATCHDAY_ADMIN_PATH);
}

async function validateSendablePayload(db: Executor, matchdayId: string) {
  const [row] = await db
    .select({ matchday: matchdays, competition: competitions, phase: phases })
    .from(matchdays)
    .innerJoin(competitions, eq(matchdays.competitionId, competitions.id))
    .innerJoin(phases, eq(matchdays.phaseId, phases.id))
    .where(eq(matchdays.id, matchdayId))
    .limit(1);
  if (!row) return;
  const windowRows = await db
    .select({ window: matchdayWindows, venue: venues })
    .from(matchdayWindows)
    .innerJoin(venues, eq(matchdayWindows.venueId, venues.id))
    .where(eq(matchdayWindows.matchdayId, matchdayId));
  const windows = windowRows.map((item) => ({
    id: item.window.id,
    venueId: item.window.venueId,
    venueName: item.venue.name,
    date: String(item.window.date),
    gateOpensAt: item.window.gateOpensAt,
    gateClosesAt: item.window.gateClosesAt,
    staffCheckInFrom: item.window.staffCheckInFrom,
    staffCheckInUntil: item.window.staffCheckInUntil,
    status: item.window.status,
  }));
  const action = lcsPassDispatchAction({
    dispatchState: row.matchday.dispatchState,
    status: row.matchday.status,
    editionId: row.competition.editionId,
    sendableWindowCount: sendableWindows(windows).length,
  });
  if (action === "skip") return;
  buildLcsPassMatchdayPayload(
    {
      sourceVersion: Math.max(row.matchday.sourceVersion, 1),
      editionId: (row.matchday.sentEditionId ?? row.competition.editionId) || "",
      competitionId: row.competition.id,
      phaseId: row.phase.id,
      phaseKind: row.phase.kind as PhaseKind,
      number: row.matchday.number,
      label: row.matchday.label,
      accessPolicy: accessPolicyFromPhaseKind(row.phase.kind),
      status: action === "cancel" ? "CANCELLED_FORCE" : row.matchday.status,
      windows,
    },
    { cancelled: action === "cancel" },
  );
}

export async function saveMatchday(form: FormData) {
  await runGiornateAction(async () => {
    const user = await requireUser();
    const parsed = z
      .object({
        id: z.string().uuid().optional().or(z.literal("")),
        competitionId: z.string().uuid(),
        phaseId: z.string().uuid(),
        number: z.coerce.number().int(),
        label: z.string().min(1).max(120),
        status: z.enum(["draft", "scheduled", "active", "closed", "cancelled"]),
      })
      .parse({
        id: formString(form, "id"),
        competitionId: formString(form, "competitionId"),
        phaseId: formString(form, "phaseId"),
        number: formString(form, "number"),
        label: formString(form, "label"),
        status: formString(form, "status") || "draft",
      });

    const competition = await loadCompetition(parsed.competitionId);
    assertCanManage(user, competition.cityId);
    const [phase] = await getDb().select().from(phases).where(eq(phases.id, parsed.phaseId)).limit(1);
    if (!phase || phase.competitionId !== parsed.competitionId) {
      throw new Error(
        `La fase scelta non appartiene alla coppa ${competition.name}. Scegli una fase di quella coppa.`,
      );
    }

    const db = getDb();
    const accessPolicy = accessPolicyFromPhaseKind(phase.kind);
    let matchdayId = parsed.id || "";

    try {
      await db.transaction(async (tx) => {
        if (parsed.id) {
          const [existing] = await tx.select().from(matchdays).where(eq(matchdays.id, parsed.id)).limit(1);
          if (!existing) throw new Error("Giornata non trovata.");
          const liveMatches = await tx
            .select({ id: matches.id, status: matches.status })
            .from(matches)
            .where(eq(matches.matchdayId, existing.id));
          const windowRows = await tx
            .select()
            .from(matchdayWindows)
            .where(eq(matchdayWindows.matchdayId, existing.id));
          const transitionError = allowedMatchdayTransitions(existing.status, parsed.status, {
            role: user.role,
            anyWindowOpen: windowRows.some((row) => row.status === "open"),
            anyMatchLive: liveMatches.some((row) => row.status === "live"),
          });
          if (transitionError) throw new Error(transitionError);
          await tx
            .update(matchdays)
            .set({
              phaseId: parsed.phaseId,
              number: parsed.number,
              label: parsed.label,
              status: parsed.status,
              accessPolicy,
              updatedAt: new Date(),
            })
            .where(eq(matchdays.id, existing.id));
          matchdayId = existing.id;
        } else {
          const [created] = await tx
            .insert(matchdays)
            .values({
              competitionId: parsed.competitionId,
              phaseId: parsed.phaseId,
              number: parsed.number,
              label: parsed.label,
              status: parsed.status as MatchdayStatusDb,
              accessPolicy,
            })
            .returning();
          matchdayId = created.id;
        }
        await validateSendablePayload(tx, matchdayId);
        await tx
          .update(matches)
          .set({ roundLabel: parsed.label, roundNumber: parsed.number })
          .where(eq(matches.matchdayId, matchdayId));
        await enqueueMatchdaySync(tx, matchdayId);
      });
    } catch (error) {
      if (error instanceof MatchdayPayloadError) throw new Error(error.message);
      throw error;
    }

    await writeAudit({
      userId: user.id,
      action: parsed.id ? "update" : "create",
      entity: "matchdays",
      entityId: matchdayId,
      summary: `Salvata giornata ${parsed.label}`,
    });
    await revalidateCupById(parsed.competitionId);
    await deliverDueOutbox(10);
  });
}

export async function saveMatchdayWindow(form: FormData) {
  await runGiornateAction(async () => {
    const user = await requireUser();
    const parsed = z
      .object({
        id: z.string().uuid().optional().or(z.literal("")),
        matchdayId: z.string().uuid(),
        venueId: z.string().uuid(),
        date: z.string().min(10),
        gateOpensAt: z.string().min(1),
        gateClosesAt: z.string().min(1),
        staffCheckInFrom: z.string().min(1),
        staffCheckInUntil: z.string().min(1),
        status: z.enum(["draft", "scheduled", "open", "closed", "cancelled"]),
      })
      .parse({
        id: formString(form, "id"),
        matchdayId: formString(form, "matchdayId"),
        venueId: formString(form, "venueId"),
        date: formString(form, "date"),
        gateOpensAt: formString(form, "gateOpensAt"),
        gateClosesAt: formString(form, "gateClosesAt"),
        staffCheckInFrom: formString(form, "staffCheckInFrom"),
        staffCheckInUntil: formString(form, "staffCheckInUntil"),
        status: formString(form, "status") || "draft",
      });

    const [day] = await getDb()
      .select({ matchday: matchdays, cityId: competitions.cityId, competitionId: competitions.id })
      .from(matchdays)
      .innerJoin(competitions, eq(matchdays.competitionId, competitions.id))
      .where(eq(matchdays.id, parsed.matchdayId))
      .limit(1);
    if (!day) throw new Error("Giornata non trovata.");
    assertCanManage(user, day.cityId);

    const gateOpensAt = parseRomeDateTime(parsed.gateOpensAt);
    const gateClosesAt = parseRomeDateTime(parsed.gateClosesAt);
    const staffCheckInFrom = parseRomeDateTime(parsed.staffCheckInFrom);
    const staffCheckInUntil = parseRomeDateTime(parsed.staffCheckInUntil);
    if (!(gateOpensAt < gateClosesAt)) throw new Error("L'apertura varchi deve precedere la chiusura.");
    if (!(staffCheckInFrom < staffCheckInUntil)) throw new Error("La fascia staff deve avere inizio precedente alla fine.");

    const values = {
      matchdayId: parsed.matchdayId,
      venueId: parsed.venueId,
      date: parsed.date,
      gateOpensAt,
      gateClosesAt,
      staffCheckInFrom,
      staffCheckInUntil,
      status: parsed.status as WindowStatusDb,
      updatedAt: new Date(),
    };
    let windowId = parsed.id || "";
    try {
      await getDb().transaction(async (tx) => {
        if (parsed.id) {
          const [existing] = await tx
            .select()
            .from(matchdayWindows)
            .where(eq(matchdayWindows.id, parsed.id))
            .limit(1);
          if (!existing) throw new Error("Finestra non trovata.");
          if (existing.matchdayId !== parsed.matchdayId) {
            throw new Error("La finestra non appartiene a questa giornata.");
          }
          await tx.update(matchdayWindows).set(values).where(eq(matchdayWindows.id, parsed.id));
          windowId = parsed.id;
        } else {
          const [created] = await tx.insert(matchdayWindows).values(values).returning({ id: matchdayWindows.id });
          windowId = created?.id ?? "";
        }
        await validateSendablePayload(tx, parsed.matchdayId);
        await enqueueMatchdaySync(tx, parsed.matchdayId);
      });
    } catch (error) {
      if (error instanceof MatchdayPayloadError) throw new Error(error.message);
      throw error;
    }

    await writeAudit({
      userId: user.id,
      action: parsed.id ? "update" : "create",
      entity: "matchday_windows",
      entityId: windowId || parsed.matchdayId,
      summary: `Salvata finestra ${parsed.date}`,
    });
    await revalidateCupById(day.competitionId);
    await deliverDueOutbox(10);
  });
}

export async function assignMatchToMatchday(form: FormData) {
  await runGiornateAction(async () => {
    const user = await requireUser();
    const matchId = formString(form, "matchId");
    const matchdayId = formString(form, "matchdayId");
    const windowId = formString(form, "windowId") || null;
    const [context] = await getDb()
      .select({ match: matches, cityId: competitions.cityId, editionId: competitions.editionId })
      .from(matches)
      .innerJoin(competitions, eq(matches.competitionId, competitions.id))
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!context) throw new Error("Partita non trovata.");
    if (!canAssignMatchToMatchday(user, context.cityId)) {
      throw new Error("Non hai i permessi per assegnare questa partita.");
    }
    const [day] = await getDb().select().from(matchdays).where(eq(matchdays.id, matchdayId)).limit(1);
    if (!day || day.competitionId !== context.match.competitionId) {
      throw new Error("La giornata non appartiene alla stessa coppa.");
    }
    let venueId = context.match.venueId;
    if (windowId) {
      const [window] = await getDb().select().from(matchdayWindows).where(eq(matchdayWindows.id, windowId)).limit(1);
      if (!window || window.matchdayId !== matchdayId) {
        throw new Error("La finestra non appartiene alla giornata scelta.");
      }
      if (context.match.venueId && context.match.venueId !== window.venueId) {
        throw new Error("L'impianto della partita non coincide con quello della finestra.");
      }
      venueId = window.venueId;
    }
    await getDb().transaction(async (tx) => {
      await assignMatchThenEnqueue({
        readMatch: async (id) => {
          const [current] = await tx.select().from(matches).where(eq(matches.id, id)).limit(1);
          return current ?? null;
        },
        writeAssignment: async (id, values) => {
          await tx
            .update(matches)
            .set({
              ...values,
              updatedAt: new Date(),
            })
            .where(eq(matches.id, id));
        },
        enqueueOutbox: (id, extraMatchIds) => enqueueMatchdaySync(tx, id, { extraMatchIds }),
        assignment: {
          matchId,
          matchdayId,
          windowId,
          venueId,
          phaseId: day.phaseId,
          roundLabel: day.label,
          roundNumber: day.number,
        },
      });
    });
    await writeAudit({
      userId: user.id,
      action: "update",
      entity: "matches",
      entityId: matchId,
      summary: `Partita assegnata alla giornata ${day.label}`,
    });
    await revalidateCupById(context.match.competitionId, { matchId });
    await deliverDueOutbox(10);
  });
}

export async function deleteMatchday(form: FormData) {
  await runGiornateAction(async () => {
    const user = await requireUser();
    const id = formString(form, "id");
    const confirm = formString(form, "confirm");
    if (confirm !== "ELIMINA") throw new Error("Conferma l'eliminazione scrivendo ELIMINA.");
    const [row] = await getDb()
      .select({ matchday: matchdays, cityId: competitions.cityId })
      .from(matchdays)
      .innerJoin(competitions, eq(matchdays.competitionId, competitions.id))
      .where(eq(matchdays.id, id))
      .limit(1);
    if (!row) return;
    assertCanManage(user, row.cityId);
    await getDb().transaction(async (tx) => {
      await enqueueMatchdaySync(tx, id, { forceCancel: true });
      await tx.delete(matchdays).where(eq(matchdays.id, id));
    });
    await writeAudit({
      userId: user.id,
      action: "delete",
      entity: "matchdays",
      entityId: id,
      summary: `Eliminata giornata ${row.matchday.label}`,
    });
    await revalidateCupById(row.matchday.competitionId);
    await deliverDueOutbox(10);
  });
}

export async function cancelMatchdayWindow(form: FormData) {
  await runGiornateAction(async () => {
    const user = await requireUser();
    const id = formString(form, "id");
    const [row] = await getDb()
      .select({ window: matchdayWindows, cityId: competitions.cityId, competitionId: competitions.id })
      .from(matchdayWindows)
      .innerJoin(matchdays, eq(matchdayWindows.matchdayId, matchdays.id))
      .innerJoin(competitions, eq(matchdays.competitionId, competitions.id))
      .where(eq(matchdayWindows.id, id))
      .limit(1);
    if (!row) return;
    assertCanManage(user, row.cityId);
    await getDb().transaction(async (tx) => {
      await tx.update(matchdayWindows).set({ status: "cancelled", updatedAt: new Date() }).where(eq(matchdayWindows.id, id));
      await tx
        .update(matches)
        .set({ windowId: null, updatedAt: new Date() })
        .where(eq(matches.windowId, id));
      await enqueueMatchdaySync(tx, row.window.matchdayId);
    });
    await writeAudit({
      userId: user.id,
      action: "update",
      entity: "matchday_windows",
      entityId: id,
      summary: "Finestra annullata",
    });
    await revalidateCupById(row.competitionId);
    await deliverDueOutbox(10);
  });
}
