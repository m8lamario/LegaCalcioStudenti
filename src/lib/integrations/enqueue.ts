import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  competitions,
  matchdayWindows,
  matchdays,
  matches,
  phases,
  venues,
} from "@/db/schema";
import {
  buildLcsPassMatchdayPayload,
  sendableWindows,
  type MatchdayWindowInput,
} from "@/lib/matchdays/payload";
import {
  accessPolicyFromPhaseKind,
  lcsPassDispatchAction,
  nextSourceVersion,
  type PhaseKind,
} from "@/lib/matchdays/policy";
import { enqueueOutbox } from "./outbox";

type Executor = {
  insert: ReturnType<typeof getDb>["insert"];
  update: ReturnType<typeof getDb>["update"];
  select: ReturnType<typeof getDb>["select"];
  delete: ReturnType<typeof getDb>["delete"];
};

function lcsPassKey(matchdayId: string, version: number) {
  return `lcs-pass:matchday:${matchdayId}:v${version}`;
}

function leonessaKey(kind: string, aggregateId: string, version: number | null, eventId: string) {
  return version == null
    ? `leonessa:${kind}:${aggregateId}:${eventId}`
    : `leonessa:${kind}:${aggregateId}:v${version}:${eventId}`;
}

export function buildLeonessaEnvelope(input: {
  eventId: string;
  type: string;
  occurredAt?: string;
  sourceVersion: number | null;
  competitionId: string;
  editionId: string | null;
  data: Record<string, unknown>;
}) {
  return JSON.stringify({
    eventId: input.eventId,
    type: input.type,
    occurredAt: input.occurredAt ?? new Date().toISOString(),
    sourceVersion: input.sourceVersion,
    competitionId: input.competitionId,
    editionId: input.editionId,
    data: input.data,
  });
}

async function enqueueLeonessa(
  db: Executor,
  input: {
    kind: string;
    aggregateType: string;
    aggregateId: string;
    sourceVersion: number | null;
    competitionId: string;
    editionId: string | null;
    data: Record<string, unknown>;
  },
) {
  const eventId = randomUUID();
  await enqueueOutbox(db, {
    id: eventId,
    target: "leonessa_app",
    kind: input.kind,
    aggregateType: input.aggregateType,
    aggregateId: input.aggregateId,
    sourceVersion: input.sourceVersion,
    idempotencyKey: leonessaKey(input.kind, input.aggregateId, input.sourceVersion, eventId),
    payload: buildLeonessaEnvelope({
      eventId,
      type: input.kind,
      sourceVersion: input.sourceVersion,
      competitionId: input.competitionId,
      editionId: input.editionId,
      data: input.data,
    }),
  });
  return eventId;
}

async function loadMatchdayBundle(db: Executor, matchdayId: string) {
  const [row] = await db
    .select({
      matchday: matchdays,
      competition: competitions,
      phase: phases,
    })
    .from(matchdays)
    .innerJoin(competitions, eq(matchdays.competitionId, competitions.id))
    .innerJoin(phases, eq(matchdays.phaseId, phases.id))
    .where(eq(matchdays.id, matchdayId))
    .limit(1);
  if (!row) return null;
  const windowRows = await db
    .select({ window: matchdayWindows, venue: venues })
    .from(matchdayWindows)
    .innerJoin(venues, eq(matchdayWindows.venueId, venues.id))
    .where(eq(matchdayWindows.matchdayId, matchdayId));
  const windowInputs: MatchdayWindowInput[] = windowRows.map((item) => ({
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
  return { ...row, windows: windowInputs };
}

function versionForSend(dispatchState: "never" | "dispatched", current: number, action: "upsert" | "cancel") {
  if (dispatchState === "never" && action === "upsert") return current;
  return nextSourceVersion(current);
}

export async function enqueueMatchdaySync(
  db: Executor,
  matchdayId: string,
  options?: { forceCancel?: boolean; extraMatchIds?: string[] },
) {
  const bundle = await loadMatchdayBundle(db, matchdayId);
  if (!bundle) return;
  const { matchday, competition, phase, windows } = bundle;
  const action = options?.forceCancel
    ? matchday.dispatchState === "dispatched"
      ? "cancel"
      : "skip"
    : lcsPassDispatchAction({
        dispatchState: matchday.dispatchState,
        status: matchday.status,
        editionId: competition.editionId,
        sendableWindowCount: sendableWindows(windows).length,
      });

  let sourceVersion = matchday.sourceVersion;
  if (action !== "skip") {
    sourceVersion = versionForSend(matchday.dispatchState, matchday.sourceVersion, action);
    const editionId = matchday.sentEditionId ?? competition.editionId;
    await db
      .update(matchdays)
      .set({
        sourceVersion,
        dispatchState: "dispatched",
        sentEditionId: editionId,
        accessPolicy: accessPolicyFromPhaseKind(phase.kind),
        updatedAt: new Date(),
      })
      .where(eq(matchdays.id, matchdayId));

    const { raw } = buildLcsPassMatchdayPayload(
      {
        sourceVersion,
        editionId: editionId || "",
        competitionId: competition.id,
        phaseId: phase.id,
        phaseKind: phase.kind as PhaseKind,
        number: matchday.number,
        label: matchday.label,
        accessPolicy: accessPolicyFromPhaseKind(phase.kind),
        status: action === "cancel" ? "CANCELLED_FORCE" : matchday.status,
        windows,
      },
      { cancelled: action === "cancel" },
    );
    await enqueueOutbox(db, {
      target: "lcs_pass",
      kind: "matchday.upsert",
      aggregateType: "matchday",
      aggregateId: matchdayId,
      sourceVersion,
      idempotencyKey: lcsPassKey(matchdayId, sourceVersion),
      payload: raw,
    });
  }

  if (matchday.status === "closed" && action !== "skip") {
    await enqueueLeonessa(db, {
      kind: "matchday.closed",
      aggregateType: "matchday",
      aggregateId: matchdayId,
      sourceVersion,
      competitionId: competition.id,
      editionId: competition.editionId,
      data: { matchdayId, sourceVersion, status: "CLOSED" },
    });
  }

  await enqueueLeonessa(db, {
    kind: "schedule.updated",
    aggregateType: "matchday",
    aggregateId: matchdayId,
    sourceVersion,
    competitionId: competition.id,
    editionId: competition.editionId,
    data: {
      competitionId: competition.id,
      matchdayIds: [matchdayId],
      matchIds: options?.extraMatchIds ?? [],
    },
  });
}

export async function enqueueMatchScheduleUpdated(
  db: Executor,
  match: { id: string; competitionId: string; version: number; matchdayId?: string | null },
  editionId: string | null,
) {
  await enqueueLeonessa(db, {
    kind: "schedule.updated",
    aggregateType: "match",
    aggregateId: match.id,
    sourceVersion: match.version,
    competitionId: match.competitionId,
    editionId,
    data: {
      competitionId: match.competitionId,
      matchdayIds: match.matchdayId ? [match.matchdayId] : [],
      matchIds: [match.id],
    },
  });
}

export async function enqueueMatchWebhook(
  db: Executor,
  input: {
    kind: "match.started" | "match.event" | "match.status" | "match.finished" | "match.deleted";
    matchId: string;
    competitionId: string;
    editionId: string | null;
    version: number;
    data: Record<string, unknown>;
  },
) {
  await enqueueLeonessa(db, {
    kind: input.kind,
    aggregateType: "match",
    aggregateId: input.matchId,
    sourceVersion: input.version,
    competitionId: input.competitionId,
    editionId: input.editionId,
    data: input.data,
  });
}

export async function enqueueCompetitionWebhook(
  db: Executor,
  input: {
    kind: "competition.deleted" | "competition.unpublished";
    competitionId: string;
    editionId: string | null;
    data: Record<string, unknown>;
  },
) {
  await enqueueLeonessa(db, {
    kind: input.kind,
    aggregateType: "competition",
    aggregateId: input.competitionId,
    sourceVersion: null,
    competitionId: input.competitionId,
    editionId: input.editionId,
    data: input.data,
  });
}

export async function enqueueCancelledForDispatchedMatchdays(
  db: Executor,
  competitionId: string,
) {
  const rows = await db
    .select({ id: matchdays.id })
    .from(matchdays)
    .where(eq(matchdays.competitionId, competitionId));
  for (const row of rows) {
    await enqueueMatchdaySync(db, row.id, { forceCancel: true });
  }
}

export async function enqueueMatchdaysAfterPhaseKindChange(db: Executor, phaseId: string) {
  const rows = await db
    .select({
      id: matchdays.id,
      dispatchState: matchdays.dispatchState,
    })
    .from(matchdays)
    .where(eq(matchdays.phaseId, phaseId));
  for (const row of rows) {
    if (row.dispatchState === "dispatched") {
      await enqueueMatchdaySync(db, row.id);
    } else {
      const [phase] = await db.select().from(phases).where(eq(phases.id, phaseId)).limit(1);
      if (phase) {
        await db
          .update(matchdays)
          .set({
            accessPolicy: accessPolicyFromPhaseKind(phase.kind),
            updatedAt: new Date(),
          })
          .where(eq(matchdays.id, row.id));
      }
    }
  }
}

export async function enqueueMatchdaysAfterVenueRename(db: Executor, venueId: string) {
  const rows = await db
    .select({ matchdayId: matchdayWindows.matchdayId, dispatchState: matchdays.dispatchState })
    .from(matchdayWindows)
    .innerJoin(matchdays, eq(matchdayWindows.matchdayId, matchdays.id))
    .where(eq(matchdayWindows.venueId, venueId));
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.dispatchState !== "dispatched" || seen.has(row.matchdayId)) continue;
    seen.add(row.matchdayId);
    await enqueueMatchdaySync(db, row.matchdayId);
  }
}

export async function enqueueLeonessaRosterUpdated(
  db: Executor,
  input: {
    competitionId: string;
    editionId: string | null;
    teamIds: string[];
    sourceVersion?: number | null;
  },
) {
  return enqueueLeonessa(db, {
    kind: "roster.updated",
    aggregateType: "competition",
    aggregateId: input.competitionId,
    sourceVersion: input.sourceVersion ?? null,
    competitionId: input.competitionId,
    editionId: input.editionId,
    data: { competitionId: input.competitionId, teamIds: input.teamIds },
  });
}

export async function enqueueLeonessaPlayerVisibilityUpdated(
  db: Executor,
  input: {
    playerId: string;
    competitionId: string;
    teamId: string;
    editionId: string | null;
    visible: boolean;
    version: number;
  },
) {
  return enqueueLeonessa(db, {
    kind: "player.visibility_updated",
    aggregateType: "player",
    aggregateId: input.playerId,
    sourceVersion: input.version,
    competitionId: input.competitionId,
    editionId: input.editionId,
    data: {
      playerId: input.playerId,
      competitionId: input.competitionId,
      teamId: input.teamId,
      visible: input.visible,
      version: input.version,
    },
  });
}

export async function enqueueLeonessaPlayerErased(
  db: Executor,
  input: {
    playerId: string;
    competitionId: string;
    teamId: string;
    editionId: string | null;
    version: number;
  },
) {
  return enqueueLeonessa(db, {
    kind: "player.erased",
    aggregateType: "player",
    aggregateId: input.playerId,
    sourceVersion: input.version,
    competitionId: input.competitionId,
    editionId: input.editionId,
    data: {
      playerId: input.playerId,
      competitionId: input.competitionId,
      teamId: input.teamId,
      version: input.version,
    },
  });
}

export async function bumpMatchVersion(db: Executor, matchId: string) {
  const [updated] = await db
    .update(matches)
    .set({
      version: sql`${matches.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(matches.id, matchId))
    .returning();
  return updated;
}
