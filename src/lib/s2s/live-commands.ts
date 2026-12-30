import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { competitions, liveCommands, matchdays, matches, players } from "@/db/schema";
import { writeAudit } from "@/lib/admin/audit";
import { applyLiveCommand } from "@/lib/live/commands";
import { jsonS2SError, jsonS2SOk, S2SError } from "./errors";
import { withLeonessaLiveCommandsS2S } from "./auth";
import { sha256Hex } from "./hmac";
import { resolveActiveStaffActor, staffCanManageMatch } from "./staff-actors";

const s2sCommandSchema = z.object({
  clientMutationId: z.string().min(8).max(80),
  matchId: z.string().uuid(),
  expectedVersion: z.number().int().nonnegative(),
  kind: z.enum([
    "clock.start",
    "clock.interval",
    "clock.resume",
    "clock.extra",
    "clock.penalties",
    "clock.finish",
    "clock.reopen",
    "event.add",
    "event.update",
    "event.delete",
    "event.undo",
  ]),
  payload: z.record(z.string(), z.unknown()).optional(),
  actor: z.object({
    leonessaStaffId: z.string().min(1),
  }),
});

export function leonessaLiveCommandClientId(matchId: string, clientMutationId: string) {
  return `lns:${sha256Hex(`${matchId}:${clientMutationId}`)}`;
}

export function hashLiveCommandBody(body: unknown) {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}

export function evaluateLiveCommandGuards(input: {
  expectedVersion: number;
  matchVersion: number;
  kind: string;
  matchdayStatus: string | null | undefined;
  userRole: string;
}) {
  if (input.expectedVersion !== input.matchVersion) return "VERSION_CONFLICT" as const;
  if (input.matchdayStatus === "closed" && input.kind !== "clock.reopen") return "MATCH_LOCKED" as const;
  if (input.kind === "clock.reopen" && input.userRole !== "admin") return "FORBIDDEN" as const;
  return null;
}

export async function assertPlayersBelongToMatch(input: {
  matchId: string;
  homeTeamId: string | null;
  awayTeamId: string | null;
  payload: Record<string, unknown> | undefined;
}) {
  const ids = [input.payload?.playerId, input.payload?.assistPlayerId, input.payload?.playerOutId].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
  if (ids.length === 0) return;
  const teamIds = [input.homeTeamId, input.awayTeamId].filter((id): id is string => Boolean(id));
  if (teamIds.length === 0) throw new S2SError("INVALID_PAYLOAD");
  const rows = await getDb().select().from(players).where(inArray(players.id, ids));
  if (rows.length !== ids.length) throw new S2SError("INVALID_PAYLOAD");
  for (const row of rows) {
    if (!teamIds.includes(row.teamId)) throw new S2SError("INVALID_PAYLOAD");
  }
}

export async function handleLeonessaLiveCommands(request: Request): Promise<Response> {
  return withLeonessaLiveCommandsS2S(request, async (ctx) => {
    let parsed: z.infer<typeof s2sCommandSchema>;
    try {
      parsed = s2sCommandSchema.parse(JSON.parse(ctx.rawBody.toString("utf8") || "{}"));
    } catch {
      throw new S2SError("INVALID_PAYLOAD");
    }

    const user = await resolveActiveStaffActor(parsed.actor.leonessaStaffId);
    if (!user) throw new S2SError("FORBIDDEN");

    const [context] = await getDb()
      .select({ match: matches, competition: competitions, matchday: matchdays })
      .from(matches)
      .innerJoin(competitions, eq(matches.competitionId, competitions.id))
      .leftJoin(matchdays, eq(matches.matchdayId, matchdays.id))
      .where(eq(matches.id, parsed.matchId))
      .limit(1);
    if (!context) throw new S2SError("MATCH_NOT_FOUND");
    if (!staffCanManageMatch(user, context.competition.cityId)) {
      throw new S2SError("FORBIDDEN");
    }

    const guard = evaluateLiveCommandGuards({
      expectedVersion: parsed.expectedVersion,
      matchVersion: context.match.version,
      kind: parsed.kind,
      matchdayStatus: context.matchday?.status,
      userRole: user.role,
    });
    if (guard === "VERSION_CONFLICT") throw new S2SError("VERSION_CONFLICT");
    if (guard === "MATCH_LOCKED") throw new S2SError("MATCH_LOCKED");
    if (guard === "FORBIDDEN") throw new S2SError("FORBIDDEN");

    await assertPlayersBelongToMatch({
      matchId: parsed.matchId,
      homeTeamId: context.match.homeTeamId,
      awayTeamId: context.match.awayTeamId,
      payload: parsed.payload,
    });

    const clientId = leonessaLiveCommandClientId(parsed.matchId, parsed.clientMutationId);
    const payloadHash = hashLiveCommandBody({
      kind: parsed.kind,
      payload: parsed.payload ?? {},
      matchId: parsed.matchId,
    });
    const [existing] = await getDb()
      .select()
      .from(liveCommands)
      .where(eq(liveCommands.clientId, clientId))
      .limit(1);
    if (existing?.payloadHash && existing.payloadHash !== payloadHash) {
      throw new S2SError("IDEMPOTENCY_CONFLICT");
    }

    const result = await applyLiveCommand(
      user,
      {
        clientId,
        matchId: parsed.matchId,
        kind: parsed.kind,
        payload: parsed.payload ?? {},
      },
      {
        payloadHash,
        leonessaStaffId: parsed.actor.leonessaStaffId,
      },
    );
    if (!result.ok) {
      if (result.status === 409) return jsonS2SError(new S2SError("IDEMPOTENCY_CONFLICT"));
      if (result.status === 403) throw new S2SError("FORBIDDEN");
      if (result.status === 404) throw new S2SError("MATCH_NOT_FOUND");
      throw new S2SError("INVALID_PAYLOAD");
    }
    await writeAudit({
      userId: user.id,
      action: parsed.kind,
      entity: "live_commands",
      entityId: parsed.matchId,
      summary: `leonessaStaffId=${parsed.actor.leonessaStaffId}`,
    });
    return jsonS2SOk({
      ok: true,
      duplicate: result.duplicate,
      matchId: parsed.matchId,
      version: context.match.version,
    });
  });
}
