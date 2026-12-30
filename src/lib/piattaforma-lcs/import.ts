import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  competitions,
  ecosystemEventCursors,
  importedStaff,
  playerAccountLinks,
  playerSessions,
  players,
  rosterImportItems,
  rosterImportRuns,
  schools,
  teams,
} from "@/db/schema";
import { revalidatePlayerSurfacesImmediate } from "@/lib/admin/revalidate";
import { writeAudit } from "@/lib/admin/audit";
import { asBlobQueueDb, deleteBlobOrQueue, type BlobDeleteFn } from "@/lib/blob-photos";
import {
  enqueueLeonessaPlayerErased,
  enqueueLeonessaPlayerVisibilityUpdated,
  enqueueLeonessaRosterUpdated,
} from "@/lib/integrations/enqueue";
import { deliverDueOutbox } from "@/lib/integrations/deliver";
import { isRosterImportUnblocked } from "@/lib/integrations/flags";
import { slugify } from "@/lib/slug";
import { createPiattaformaClient, type PiattaformaLcsClient } from "./client";
import {
  anonymizeImportedPlayerPatch,
  decidePostAckHold,
  findMissingFromRefresh,
  groupRosterByTeam,
  indexRejected,
  isMemberEligible,
  matchLocalPlayer,
  snapshotFromMember,
} from "./import-core";
import { parseJerseyNumber, type LeagueRosterMember } from "./types";

export class ImportBlockedError extends Error {
  constructor(message = "Import rose bloccato: accendere PIATTAFORMA_LCS_EVENTS_ENABLED e PIATTAFORMA_LCS_IMPORT_ENABLED.") {
    super(message);
    this.name = "ImportBlockedError";
  }
}

export function assertImportUnblocked() {
  if (!isRosterImportUnblocked()) {
    throw new ImportBlockedError();
  }
}

export type TeamMapping = {
  externalTeamId: string;
  localTeamId?: string | null;
  create?: boolean;
  schoolId?: string | null;
  teamName?: string | null;
};

function db() {
  return getDb();
}

async function loadCompetition(competitionId: string) {
  const [row] = await db().select().from(competitions).where(eq(competitions.id, competitionId)).limit(1);
  return row ?? null;
}

function consentCursorVersion(member: LeagueRosterMember) {
  return member.sourceVersion;
}

export async function previewImport(input: {
  competitionId: string;
  editionId: string;
  includeStaff?: boolean;
  client?: PiattaformaLcsClient;
}) {
  assertImportUnblocked();
  const competition = await loadCompetition(input.competitionId);
  if (!competition) throw new Error("Competizione non trovata.");
  const client = input.client ?? createPiattaformaClient();
  const [remoteTeams, members] = await Promise.all([
    client.listEditionTeams(input.editionId),
    client.getRoster({
      editionId: input.editionId,
      includeStaff: Boolean(input.includeStaff),
    }),
  ]);
  const localTeams = await db().select().from(teams).where(eq(teams.competitionId, input.competitionId));
  const localPlayers = await db()
    .select()
    .from(players)
    .where(
      inArray(
        players.teamId,
        localTeams.map((team) => team.id).concat(["00000000-0000-0000-0000-000000000000"]),
      ),
    );
  const byExternal = new Map(localTeams.filter((team) => team.externalTeamId).map((team) => [team.externalTeamId!, team]));
  const groups = groupRosterByTeam(members).map((group) => {
    const mapped = group.teamId ? byExternal.get(group.teamId) : undefined;
    const groupPlayers = localPlayers.filter((player) => player.teamId === mapped?.id);
    return {
      externalTeamId: group.teamId,
      teamName: group.teamName,
      schoolName: group.schoolName,
      localTeamId: mapped?.id ?? null,
      localTeamName: mapped?.name ?? null,
      members: group.members.map((member) => {
        const jersey = parseJerseyNumber(member.jerseyNumber);
        const match = mapped ? matchLocalPlayer(groupPlayers, member, jersey) : null;
        return {
          registrationId: member.registrationId,
          externalUserId: member.externalUserId,
          category: member.category,
          displayName: member.displayName,
          jerseyNumber: jersey,
          rosterRole: member.rosterRole,
          eligibility: member.eligibility,
          userLifecycle: member.userLifecycle,
          eligible: isMemberEligible(member),
          blocked: !isMemberEligible(member),
          staff: member.category === "STAFF",
          consents: member.consents,
          localPlayerId: match?.id ?? null,
          sourceVersion: member.sourceVersion,
        };
      }),
    };
  });
  return {
    competitionId: competition.id,
    editionId: input.editionId,
    remoteTeams,
    groups,
  };
}

export async function applyImport(input: {
  competitionId: string;
  editionId: string;
  includeStaff?: boolean;
  mappings: TeamMapping[];
  createdBy: string;
  client?: PiattaformaLcsClient;
  deleteBlob?: BlobDeleteFn;
}) {
  assertImportUnblocked();
  const competition = await loadCompetition(input.competitionId);
  if (!competition) throw new Error("Competizione non trovata.");
  const client = input.client ?? createPiattaformaClient();

  await db()
    .update(competitions)
    .set({ editionId: input.editionId, updatedAt: new Date() })
    .where(eq(competitions.id, input.competitionId));

  const mappingByExternal = new Map(input.mappings.map((item) => [item.externalTeamId, item]));
  const members = await client.getRoster({
    editionId: input.editionId,
    includeStaff: Boolean(input.includeStaff),
  });
  const now = new Date();
  const [run] = await db()
    .insert(rosterImportRuns)
    .values({
      competitionId: input.competitionId,
      editionId: input.editionId,
      includeStaff: Boolean(input.includeStaff),
      status: "running",
      createdBy: input.createdBy,
    })
    .returning();

  const teamIds = new Set<string>();
  const playerIds: string[] = [];
  const ackMembers: LeagueRosterMember[] = [];

  try {
    for (const group of groupRosterByTeam(members)) {
      if (!group.teamId) continue;
      const mapping = mappingByExternal.get(group.teamId);
      if (!mapping) continue;
      const localTeam = await resolveLocalTeam({
        competitionId: input.competitionId,
        mapping,
        fallbackName: mapping.teamName || group.teamName,
      });
      if (!localTeam) continue;
      teamIds.add(localTeam.id);
      const existing = await db().select().from(players).where(eq(players.teamId, localTeam.id));
      for (const member of group.members) {
        const jersey = parseJerseyNumber(member.jerseyNumber);
        const snapshot = snapshotFromMember(member, now);
        if (member.category === "STAFF") {
          if (!input.includeStaff) continue;
          const [existingStaff] = await db()
            .select()
            .from(importedStaff)
            .where(eq(importedStaff.registrationId, member.registrationId))
            .limit(1);
          let staffId = existingStaff?.id;
          if (staffId) {
            await db()
              .update(importedStaff)
              .set({ ...snapshot, visibilityHold: true, teamId: localTeam.id, updatedAt: now })
              .where(eq(importedStaff.id, staffId));
          } else {
            const [createdStaff] = await db()
              .insert(importedStaff)
              .values({
                competitionId: input.competitionId,
                teamId: localTeam.id,
                ...snapshot,
                visibilityHold: true,
                importedAt: now,
              })
              .returning();
            staffId = createdStaff.id;
          }
          await db().insert(rosterImportItems).values({
            runId: run.id,
            registrationId: member.registrationId,
            importedStaffId: staffId,
            displayName: member.displayName,
            rosterRole: member.rosterRole,
            jerseyNumber: jersey,
            status: "pending",
          });
          ackMembers.push(member);
          continue;
        }

        const matched = matchLocalPlayer(existing, member, jersey);
        const playerValues = {
          teamId: localTeam.id,
          name: member.displayName || "Giocatore",
          number: jersey,
          position: member.rosterRole,
          ...snapshot,
          visibilityHold: true,
          importedAt: now,
          updatedAt: now,
        };
        let playerId = matched?.id;
        if (playerId) {
          await db()
            .update(players)
            .set({
              ...playerValues,
              version: sql`${players.version} + 1`,
            })
            .where(eq(players.id, playerId));
        } else {
          const [created] = await db().insert(players).values(playerValues).returning({ id: players.id });
          playerId = created.id;
          existing.push({
            id: playerId,
            registrationId: member.registrationId,
            number: jersey,
            name: playerValues.name,
            firstName: member.firstName,
            displayName: member.displayName,
          } as (typeof existing)[number]);
        }
        playerIds.push(playerId);
        await db().insert(rosterImportItems).values({
          runId: run.id,
          registrationId: member.registrationId,
          playerId,
          displayName: member.displayName,
          rosterRole: member.rosterRole,
          jerseyNumber: jersey,
          status: "pending",
        });
        ackMembers.push(member);
      }
    }

    const ack = await client.importAckAll(
      input.editionId,
      ackMembers.map((member) => ({
        externalUserId: member.externalUserId,
        registrationId: member.registrationId,
        category: member.category,
        sourceVersion: member.sourceVersion,
      })),
    );
    const rejected = indexRejected(ack.rejected ?? []);
    await db()
      .update(players)
      .set({ importAckedAt: now })
      .where(
        inArray(
          players.registrationId,
          ackMembers.filter((member) => !rejected.has(member.registrationId)).map((m) => m.registrationId),
        ),
      );

    const reconcile = await reconcileAfterAck({
      competitionId: input.competitionId,
      editionId: input.editionId,
      teamIds: [...teamIds],
      imported: ackMembers,
      rejected,
      client,
      deleteBlob: input.deleteBlob,
    });

    await db()
      .update(rosterImportRuns)
      .set({
        status: reconcile.ok ? "reconciled" : "hold",
        finishedAt: new Date(),
        errorSummary: reconcile.ok ? null : "Riconciliazione post-ack incompleta; visibility_hold resta attivo.",
        updatedAt: new Date(),
      })
      .where(eq(rosterImportRuns.id, run.id));

    await writeAudit({
      userId: input.createdBy,
      action: "roster.import",
      entity: "competitions",
      entityId: input.competitionId,
      summary: `Import rosa edizione ${input.editionId}`,
    });

    return { runId: run.id, ack, reconcile, playerIds, teamIds: [...teamIds] };
  } catch (error) {
    await db()
      .update(rosterImportRuns)
      .set({
        status: "failed",
        errorSummary: error instanceof Error ? error.message : String(error),
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(rosterImportRuns.id, run.id));
    throw error;
  }
}

async function resolveLocalTeam(input: {
  competitionId: string;
  mapping: TeamMapping;
  fallbackName: string;
}) {
  if (input.mapping.localTeamId) {
    await db()
      .update(teams)
      .set({ externalTeamId: input.mapping.externalTeamId })
      .where(eq(teams.id, input.mapping.localTeamId));
    const [row] = await db().select().from(teams).where(eq(teams.id, input.mapping.localTeamId)).limit(1);
    return row ?? null;
  }
  const [existing] = await db()
    .select()
    .from(teams)
    .where(
      and(eq(teams.competitionId, input.competitionId), eq(teams.externalTeamId, input.mapping.externalTeamId)),
    )
    .limit(1);
  if (existing) return existing;
  if (!input.mapping.create || !input.mapping.schoolId) return null;
  const [school] = await db().select().from(schools).where(eq(schools.id, input.mapping.schoolId)).limit(1);
  if (!school) return null;
  const name = input.fallbackName;
  const [created] = await db()
    .insert(teams)
    .values({
      schoolId: school.id,
      competitionId: input.competitionId,
      name,
      slug: slugify(name),
      externalTeamId: input.mapping.externalTeamId,
    })
    .returning();
  return created;
}

export async function reconcileAfterAck(input: {
  competitionId: string;
  editionId: string;
  teamIds: string[];
  imported: LeagueRosterMember[];
  rejected: Set<string>;
  client?: PiattaformaLcsClient;
  deleteBlob?: BlobDeleteFn;
}) {
  const client = input.client ?? createPiattaformaClient();
  const now = new Date();
  const refreshed: LeagueRosterMember[] = [];
  try {
    if (input.teamIds.length === 0) {
      refreshed.push(...(await client.getRoster({ editionId: input.editionId })));
    } else {
      const local = await db().select().from(teams).where(inArray(teams.id, input.teamIds));
      for (const team of local) {
        if (!team.externalTeamId) continue;
        refreshed.push(
          ...(await client.getRoster({ editionId: input.editionId, teamId: team.externalTeamId })),
        );
      }
    }
  } catch {
    return { ok: false as const, released: 0, revoked: 0 };
  }

  const refreshedByReg = new Map(refreshed.map((member) => [member.registrationId, member]));
  const missing = findMissingFromRefresh(
    input.imported.map((item) => item.registrationId),
    refreshed,
  );
  const rows = await db()
    .select()
    .from(players)
    .where(
      inArray(
        players.registrationId,
        input.imported.map((item) => item.registrationId),
      ),
    );

  let released = 0;
  let revoked = 0;
  const changedPlayerIds: string[] = [];
  for (const row of rows) {
    if (!row.registrationId) continue;
    const [cursor] = await db()
      .select()
      .from(ecosystemEventCursors)
      .where(
        and(
          eq(ecosystemEventCursors.scope, "registration"),
          eq(ecosystemEventCursors.scopeId, row.registrationId),
        ),
      )
      .limit(1);
    const fresh = refreshedByReg.get(row.registrationId);
    const decision = decidePostAckHold({
      registrationId: row.registrationId,
      sourceVersion: fresh?.sourceVersion ?? 0,
      lastSourceVersion: cursor?.lastSourceVersion ?? 0,
      rejected: input.rejected.has(row.registrationId),
      stillOnRoster: Boolean(fresh) && !missing.includes(row.registrationId),
      eligible: fresh ? isMemberEligible(fresh) : false,
    });
    if (decision === "revoke") {
      const [updated] = await db()
        .update(players)
        .set({
          visibilityHold: true,
          revokedAt: now,
          version: sql`${players.version} + 1`,
          updatedAt: now,
        })
        .where(eq(players.id, row.id))
        .returning();
      revoked += 1;
      if (updated) changedPlayerIds.push(updated.id);
      continue;
    }
    if (decision === "keep-hold") {
      continue;
    }
    const snapshot = fresh ? snapshotFromMember(fresh, now) : null;
    const [updated] = await db()
      .update(players)
      .set({
        ...(snapshot ?? {}),
        visibilityHold: false,
        revokedAt: null,
        version: sql`${players.version} + 1`,
        updatedAt: now,
      })
      .where(eq(players.id, row.id))
      .returning();
    if (fresh) {
      const nextVersion = Math.max(cursor?.lastSourceVersion ?? 0, consentCursorVersion(fresh));
      await db()
        .insert(ecosystemEventCursors)
        .values({
          scope: "registration",
          scopeId: row.registrationId,
          lastSourceVersion: nextVersion,
          erased: false,
          cacheInvalidatedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [ecosystemEventCursors.scope, ecosystemEventCursors.scopeId],
          set: {
            lastSourceVersion: sql`greatest(${ecosystemEventCursors.lastSourceVersion}, ${nextVersion})`,
            cacheInvalidatedAt: now,
            updatedAt: now,
          },
        });
    }
    released += 1;
    if (updated) changedPlayerIds.push(updated.id);
  }

  await revalidatePlayerSurfacesImmediate({
    competitionId: input.competitionId,
    teamIds: input.teamIds,
    playerIds: changedPlayerIds,
  });
  const [competition] = await db()
    .select()
    .from(competitions)
    .where(eq(competitions.id, input.competitionId))
    .limit(1);
  await enqueueLeonessaRosterUpdated(db(), {
    competitionId: input.competitionId,
    editionId: competition?.editionId ?? input.editionId,
    teamIds: input.teamIds,
  });
  for (const playerId of changedPlayerIds) {
    const [player] = await db().select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) continue;
    await enqueueLeonessaPlayerVisibilityUpdated(db(), {
      playerId: player.id,
      competitionId: input.competitionId,
      teamId: player.teamId,
      editionId: player.editionId,
      visible: !player.visibilityHold && !player.revokedAt && !player.erasedAt,
      version: player.version,
    });
  }
  try {
    await deliverDueOutbox(10);
  } catch {
    // opportunistic
  }
  return { ok: true as const, released, revoked };
}

export async function unackAndErasePlayer(input: {
  playerId: string;
  userId: string;
  client?: PiattaformaLcsClient;
  deleteBlob?: BlobDeleteFn;
}) {
  assertImportUnblocked();
  const [row] = await db()
    .select({ player: players, competition: competitions })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(eq(players.id, input.playerId))
    .limit(1);
  if (!row) throw new Error("Giocatore non trovato.");
  const { player, competition } = row;
  if (!player.registrationId || !player.externalUserId || !player.editionId) {
    throw new Error("Giocatore non importato da piattaforma-lcs.");
  }
  const client = input.client ?? createPiattaformaClient();
  await client.importUnack(player.editionId, [
    {
      externalUserId: player.externalUserId,
      registrationId: player.registrationId,
      category: "PLAYER",
    },
  ]);
  const photoUrl = player.photoBlobUrl;
  const photoPath = player.photoBlobPathname;
  const now = new Date();
  const patch = anonymizeImportedPlayerPatch(now);
  const [updated] = await db()
    .update(players)
    .set({ ...patch, version: sql`${players.version} + 1`, updatedAt: now })
    .where(eq(players.id, player.id))
    .returning();
  if (player.externalUserId) {
    const links = await db()
      .select()
      .from(playerAccountLinks)
      .where(eq(playerAccountLinks.externalUserId, player.externalUserId));
    if (links.length > 0) {
      await db()
        .update(playerAccountLinks)
        .set({ status: "revoked", revokedAt: now })
        .where(eq(playerAccountLinks.externalUserId, player.externalUserId));
      await db()
        .delete(playerSessions)
        .where(
          inArray(
            playerSessions.playerAccountId,
            links.map((link) => link.playerAccountId),
          ),
        );
    }
  }
  await deleteBlobOrQueue({
    db: asBlobQueueDb(db()),
    url: photoUrl,
    pathname: photoPath,
    deleteBlob: input.deleteBlob,
  });
  await revalidatePlayerSurfacesImmediate({
    competitionId: competition.id,
    teamIds: [player.teamId],
    playerIds: [player.id],
  });
  await enqueueLeonessaPlayerErased(db(), {
    playerId: player.id,
    competitionId: competition.id,
    teamId: player.teamId,
    editionId: competition.editionId,
    version: updated?.version ?? player.version + 1,
  });
  try {
    await deliverDueOutbox(10);
  } catch {
    // opportunistic
  }
  await writeAudit({
    userId: input.userId,
    action: "roster.unack",
    entity: "players",
    entityId: player.id,
    summary: "Rimozione giocatore importato con cancellazione dati personali",
  });
  return { ok: true as const, playerId: player.id };
}

export async function reconcileFromPiattaforma(input: {
  competitionId: string;
  teamId?: string | null;
  createdBy: string;
  client?: PiattaformaLcsClient;
  deleteBlob?: BlobDeleteFn;
}) {
  assertImportUnblocked();
  const competition = await loadCompetition(input.competitionId);
  if (!competition?.editionId) throw new Error("Competizione senza editionId.");
  const client = input.client ?? createPiattaformaClient();
  const localTeams = input.teamId
    ? await db().select().from(teams).where(eq(teams.id, input.teamId))
    : await db().select().from(teams).where(eq(teams.competitionId, input.competitionId));
  const now = new Date();
  const changed: string[] = [];
  const teamIds = localTeams.map((team) => team.id);
  for (const team of localTeams) {
    if (!team.externalTeamId) continue;
    const remote = await client.getRoster({
      editionId: competition.editionId,
      teamId: team.externalTeamId,
      includeStaff: true,
    });
    const remoteByReg = new Map(remote.map((member) => [member.registrationId, member]));
    const localPlayers = await db().select().from(players).where(eq(players.teamId, team.id));
    for (const player of localPlayers) {
      if (!player.registrationId) continue;
      const fresh = remoteByReg.get(player.registrationId);
      if (!fresh || !isMemberEligible(fresh)) {
        const [updated] = await db()
          .update(players)
          .set({
            visibilityHold: true,
            revokedAt: player.revokedAt ?? now,
            version: sql`${players.version} + 1`,
            updatedAt: now,
          })
          .where(eq(players.id, player.id))
          .returning();
        if (updated) changed.push(updated.id);
        continue;
      }
      const snapshot = snapshotFromMember(fresh, now);
      const [updated] = await db()
        .update(players)
        .set({
          ...snapshot,
          visibilityHold: false,
          revokedAt: null,
          version: sql`${players.version} + 1`,
          updatedAt: now,
        })
        .where(eq(players.id, player.id))
        .returning();
      if (updated) changed.push(updated.id);
    }
  }
  await revalidatePlayerSurfacesImmediate({
    competitionId: input.competitionId,
    teamIds,
    playerIds: changed,
  });
  await enqueueLeonessaRosterUpdated(db(), {
    competitionId: input.competitionId,
    editionId: competition.editionId,
    teamIds,
  });
  for (const playerId of changed) {
    const [player] = await db().select().from(players).where(eq(players.id, playerId)).limit(1);
    if (!player) continue;
    await enqueueLeonessaPlayerVisibilityUpdated(db(), {
      playerId: player.id,
      competitionId: input.competitionId,
      teamId: player.teamId,
      editionId: player.editionId,
      visible: !player.visibilityHold && !player.revokedAt && !player.erasedAt,
      version: player.version,
    });
  }
  try {
    await deliverDueOutbox(10);
  } catch {
    // opportunistic
  }
  await writeAudit({
    userId: input.createdBy,
    action: "roster.reconcile",
    entity: "competitions",
    entityId: input.competitionId,
    summary: "Riconciliazione rosa da piattaforma-lcs",
  });
  return { ok: true as const, playerIds: changed };
}
