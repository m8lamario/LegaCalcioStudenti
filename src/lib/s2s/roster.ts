import { and, asc, eq, gt, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  competitions,
  matchEvents,
  matches,
  players,
  schools,
  teams,
} from "@/db/schema";
import { isLeonessaRosterS2SEnabled } from "@/lib/integrations/flags";
import { computeCards, computeScorers } from "@/lib/match-stats";
import { loadPreferencesByExternalUserIds, prefsForExternalUser } from "@/lib/player-preferences";
import {
  resolveOperationalDisplayName,
  resolvePublicPlayerView,
  type PublicPlayerView,
} from "@/lib/player-visibility";
import { S2SError } from "./errors";
import { decodeS2SCursor, encodeS2SCursor, parseS2SLimit } from "./pagination";
import { requirePublishedCompetition } from "./queries";

export type RosterPlayerRow = {
  player: typeof players.$inferSelect;
  team: typeof teams.$inferSelect;
  school: typeof schools.$inferSelect | null;
  competition: typeof competitions.$inferSelect;
};

export function toPublicRosterItem(
  row: RosterPlayerRow,
  view: PublicPlayerView,
) {
  return {
    playerId: view.playerId,
    teamId: row.team.id,
    teamName: row.team.name,
    schoolName: row.school?.name ?? null,
    jerseyNumber: row.player.number,
    position: row.player.position,
    displayLabel: view.displayLabel,
    fullName: view.fullName,
    photoUrl: view.photoUrl,
    visibility: {
      profileAllowed: view.profileAllowed,
      statsAllowed: view.statsAllowed,
      photoAllowed: view.photoAllowed,
    },
    version: view.version,
    updatedAt: row.player.updatedAt.toISOString(),
  };
}

export function toFantasyRosterItem(row: RosterPlayerRow) {
  return {
    playerId: row.player.id,
    teamId: row.team.id,
    jerseyNumber: row.player.number,
    position: row.player.position,
    version: row.player.version,
    updatedAt: row.player.updatedAt.toISOString(),
  };
}

export function toStaffOperationalRosterItem(row: RosterPlayerRow) {
  return {
    playerId: row.player.id,
    teamId: row.team.id,
    teamName: row.team.name,
    jerseyNumber: row.player.number,
    position: row.player.position,
    displayName: resolveOperationalDisplayName(row.player),
  };
}

export function maskPublicLiveEvent(input: {
  event: typeof matchEvents.$inferSelect;
  views: Map<string, PublicPlayerView>;
  rosterS2SEnabled: boolean;
}) {
  const base = {
    eventId: input.event.id,
    type: input.event.type,
    minute: input.event.minute,
    teamId: input.event.teamId,
    goalKind: input.event.goalKind,
    shootout: input.event.shootout,
    shirtNumber: input.event.shirtNumber,
    deleted: Boolean(input.event.deletedAt),
    displayLabel: null as string | null,
    playerId: null as string | null,
    assistPlayerId: null as string | null,
    playerOutId: null as string | null,
  };
  if (!input.rosterS2SEnabled) {
    return {
      eventId: base.eventId,
      type: base.type,
      minute: base.minute,
      teamId: base.teamId,
      goalKind: base.goalKind,
      shootout: base.shootout,
      shirtNumber: base.shirtNumber,
      deleted: base.deleted,
    };
  }
  const pick = (id: string | null) => {
    if (!id) return { id: null as string | null, label: null as string | null };
    const view = input.views.get(id);
    if (!view) return { id: null, label: null };
    if (!view.isLegacy && !view.statsAllowed) {
      return { id: null, label: view.matchLabel };
    }
    return { id: view.playerId, label: view.matchLabel };
  };
  const player = pick(input.event.playerId);
  const assist = pick(input.event.assistPlayerId);
  const out = pick(input.event.playerOutId);
  return {
    ...base,
    displayLabel: player.label,
    playerId: player.id,
    assistPlayerId: assist.id,
    playerOutId: out.id,
  };
}

export function toFantasyEvent(event: typeof matchEvents.$inferSelect) {
  return {
    eventId: event.id,
    type: event.type,
    minute: event.minute,
    teamId: event.teamId,
    playerId: event.playerId,
    assistPlayerId: event.assistPlayerId,
    playerOutId: event.playerOutId,
    goalKind: event.goalKind,
    shootout: event.shootout,
    deleted: Boolean(event.deletedAt),
  };
}

function activeImportedOrLegacy(player: typeof players.$inferSelect) {
  const view = resolvePublicPlayerView(player, null);
  return view.visibleInRoster;
}

async function loadRosterRows(competitionId: string, teamId?: string | null, afterId?: string | null) {
  const conditions = [eq(teams.competitionId, competitionId), isNull(players.erasedAt), isNull(players.revokedAt)];
  if (teamId) conditions.push(eq(players.teamId, teamId));
  if (afterId) conditions.push(gt(players.id, afterId));
  return getDb()
    .select({
      player: players,
      team: teams,
      school: schools,
      competition: competitions,
    })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .leftJoin(schools, eq(teams.schoolId, schools.id))
    .where(and(...conditions))
    .orderBy(asc(players.id));
}

export async function getLeonessaCompetitionRoster(
  competitionId: string,
  query: { teamId?: string | null; cursor?: string | null; limit?: string | null },
) {
  await requirePublishedCompetition(competitionId);
  const limit = parseS2SLimit(query.limit ?? null);
  const afterId = decodeS2SCursor(query.cursor ?? null);
  const rows = await loadRosterRows(competitionId, query.teamId, afterId);
  const prefsMap = await loadPreferencesByExternalUserIds(
    rows.map((row) => row.player.externalUserId).filter((id): id is string => Boolean(id)),
  );
  const visible = rows
    .map((row) => ({
      row,
      view: resolvePublicPlayerView(row.player, prefsForExternalUser(prefsMap, row.player.externalUserId)),
    }))
    .filter((item) => item.view.visibleInRoster);
  const page = visible.slice(0, limit);
  const next = visible.length > limit ? encodeS2SCursor(page[page.length - 1]!.row.player.id) : null;
  return {
    competitionId,
    players: page.map((item) => toPublicRosterItem(item.row, item.view)),
    nextCursor: next,
  };
}

export async function getLeonessaPlayer(playerId: string) {
  const [row] = await getDb()
    .select({
      player: players,
      team: teams,
      school: schools,
      competition: competitions,
    })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .leftJoin(schools, eq(teams.schoolId, schools.id))
    .where(eq(players.id, playerId))
    .limit(1);
  if (!row || row.competition.status !== "published") {
    throw new S2SError("NOT_FOUND");
  }
  const prefsMap = await loadPreferencesByExternalUserIds(
    row.player.externalUserId ? [row.player.externalUserId] : [],
  );
  const view = resolvePublicPlayerView(
    row.player,
    prefsForExternalUser(prefsMap, row.player.externalUserId),
  );
  if (!view.visibleInRoster) {
    throw new S2SError("NOT_FOUND");
  }
  const roster = toPublicRosterItem(row, view);
  let stats: { goals: number; yellow: number; red: number } | null = null;
  if (view.statsAllowed) {
    const events = await getDb()
      .select()
      .from(matchEvents)
      .where(eq(matchEvents.playerId, playerId));
    const scorers = computeScorers(
      events.map((event) => ({
        type: event.type,
        playerId: event.playerId,
        teamId: event.teamId,
        statsAllowed: true,
        isLegacy: view.isLegacy,
        goalKind: event.goalKind,
        shootout: event.shootout,
        deletedAt: event.deletedAt,
      })),
      1000,
    );
    const cards = computeCards(
      events.map((event) => ({
        type: event.type,
        playerId: event.playerId,
        teamId: event.teamId,
        statsAllowed: true,
        isLegacy: view.isLegacy,
        deletedAt: event.deletedAt,
      })),
    );
    stats = {
      goals: scorers[0]?.goals ?? 0,
      yellow: cards[0]?.yellow ?? 0,
      red: cards[0]?.red ?? 0,
    };
  }
  return {
    ...roster,
    competitionId: row.competition.id,
    stats,
  };
}

export async function lookupPlayersByExternalUserId(externalUserId: string) {
  const rows = await getDb()
    .select({
      player: players,
      team: teams,
      competition: competitions,
    })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(and(eq(players.externalUserId, externalUserId), eq(competitions.status, "published")));
  const prefsMap = await loadPreferencesByExternalUserIds([externalUserId]);
  return {
    players: rows
      .filter((row) => !row.player.erasedAt)
      .map((row) => {
        const view = resolvePublicPlayerView(row.player, prefsForExternalUser(prefsMap, externalUserId));
        return {
          playerId: row.player.id,
          competitionId: row.competition.id,
          teamId: row.team.id,
          editionId: row.player.editionId,
          visible: view.visibleInRoster,
          version: row.player.version,
        };
      }),
  };
}

export async function getFantasyCompetitionRoster(
  competitionId: string,
  query: { teamId?: string | null; cursor?: string | null; limit?: string | null },
) {
  await requirePublishedCompetition(competitionId);
  const limit = parseS2SLimit(query.limit ?? null);
  const afterId = decodeS2SCursor(query.cursor ?? null);
  const rows = await loadRosterRows(competitionId, query.teamId, afterId);
  const visible = rows.filter((row) => activeImportedOrLegacy(row.player));
  const page = visible.slice(0, limit);
  return {
    competitionId,
    players: page.map(toFantasyRosterItem),
    nextCursor: visible.length > limit ? encodeS2SCursor(page[page.length - 1]!.player.id) : null,
  };
}

export async function getFantasyMatchEvents(matchId: string) {
  const [match] = await getDb().select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) throw new S2SError("MATCH_NOT_FOUND");
  await requirePublishedCompetition(match.competitionId);
  const events = await getDb().select().from(matchEvents).where(eq(matchEvents.matchId, matchId));
  return {
    matchId,
    events: events.map(toFantasyEvent),
  };
}

export async function getStaffMatchRoster(matchId: string) {
  const [match] = await getDb().select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match) throw new S2SError("MATCH_NOT_FOUND");
  const competition = await requirePublishedCompetition(match.competitionId);
  const teamIds = [match.homeTeamId, match.awayTeamId].filter((id): id is string => Boolean(id));
  if (teamIds.length === 0) return { matchId, competitionId: competition.id, players: [] as ReturnType<typeof toStaffOperationalRosterItem>[] };
  const rows = await getDb()
    .select({
      player: players,
      team: teams,
      school: schools,
      competition: competitions,
    })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .leftJoin(schools, eq(teams.schoolId, schools.id))
    .where(and(inArray(players.teamId, teamIds), isNull(players.erasedAt), isNull(players.revokedAt)));
  return {
    matchId,
    competitionId: competition.id,
    players: rows.filter((row) => activeImportedOrLegacy(row.player)).map(toStaffOperationalRosterItem),
  };
}

export async function loadEventPlayerViews(playerIds: string[]) {
  const ids = [...new Set(playerIds.filter(Boolean))];
  const map = new Map<string, PublicPlayerView>();
  if (ids.length === 0) return map;
  const rows = await getDb().select().from(players).where(inArray(players.id, ids));
  const prefsMap = await loadPreferencesByExternalUserIds(
    rows.map((row) => row.externalUserId).filter((id): id is string => Boolean(id)),
  );
  for (const row of rows) {
    map.set(row.id, resolvePublicPlayerView(row, prefsForExternalUser(prefsMap, row.externalUserId)));
  }
  return map;
}

export { isLeonessaRosterS2SEnabled };
