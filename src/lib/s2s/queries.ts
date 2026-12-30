import { and, eq, gte, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import {
  competitions,
  groups,
  matchEvents,
  matchdays,
  matchdayWindows,
  matches,
  phases,
  schools,
  teams,
  venues,
} from "@/db/schema";
import { computeAttackDefense, computeCards, computeScorers } from "@/lib/match-stats";
import { formatIsoOffset } from "@/lib/matchdays/iso";
import {
  accessPolicyToJson,
  matchdayStatusToJson,
  windowStatusToJson,
  type PhaseKind,
} from "@/lib/matchdays/policy";
import { DEFAULT_STANDINGS_RULES, computeStandings } from "@/lib/standings";
import { S2SError } from "./errors";

const homeTeams = alias(teams, "s2s_home_teams");
const awayTeams = alias(teams, "s2s_away_teams");
const homeSchools = alias(schools, "s2s_home_schools");
const awaySchools = alias(schools, "s2s_away_schools");

function parseUpdatedSince(raw: string | null): Date | null {
  if (!raw) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) throw new S2SError("INVALID_PAYLOAD");
  return date;
}

export async function requirePublishedCompetition(competitionId: string) {
  const [row] = await getDb()
    .select()
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);
  if (!row || row.status !== "published") {
    throw new S2SError("NOT_FOUND");
  }
  return row;
}

function teamPayload(
  team: typeof teams.$inferSelect | null,
  school: typeof schools.$inferSelect | null,
) {
  if (!team) return null;
  return {
    teamId: team.id,
    name: team.name,
    schoolName: school?.name ?? null,
  };
}

export async function listPublishedCompetitions() {
  const rows = await getDb()
    .select({
      id: competitions.id,
      slug: competitions.slug,
      name: competitions.name,
      season: competitions.season,
      editionId: competitions.editionId,
    })
    .from(competitions)
    .where(eq(competitions.status, "published"));
  return rows;
}

export async function listCompetitionMatchdays(competitionId: string, updatedSinceRaw: string | null) {
  await requirePublishedCompetition(competitionId);
  const updatedSince = parseUpdatedSince(updatedSinceRaw);
  const dayRows = await getDb()
    .select({ matchday: matchdays, phase: phases })
    .from(matchdays)
    .innerJoin(phases, eq(matchdays.phaseId, phases.id))
    .where(
      updatedSince
        ? and(eq(matchdays.competitionId, competitionId), gte(matchdays.updatedAt, updatedSince))
        : eq(matchdays.competitionId, competitionId),
    );
  const ids = dayRows.map((row) => row.matchday.id);
  const windowRows =
    ids.length === 0
      ? []
      : await getDb()
          .select({ window: matchdayWindows, venue: venues })
          .from(matchdayWindows)
          .innerJoin(venues, eq(matchdayWindows.venueId, venues.id))
          .where(inArray(matchdayWindows.matchdayId, ids));
  const windowsByDay = new Map<string, typeof windowRows>();
  for (const row of windowRows) {
    const list = windowsByDay.get(row.window.matchdayId) ?? [];
    list.push(row);
    windowsByDay.set(row.window.matchdayId, list);
  }
  return dayRows.map(({ matchday, phase }) => ({
    matchdayId: matchday.id,
    competitionId: matchday.competitionId,
    phaseId: matchday.phaseId,
    phaseKind: phase.kind,
    number: matchday.number,
    label: matchday.label,
    accessPolicy: accessPolicyToJson(matchday.accessPolicy),
    status: matchdayStatusToJson(matchday.status) ?? "SCHEDULED",
    sourceVersion: matchday.sourceVersion,
    updatedAt: matchday.updatedAt.toISOString(),
    windows: (windowsByDay.get(matchday.id) ?? [])
      .filter((item) => windowStatusToJson(item.window.status))
      .map((item) => ({
        windowId: item.window.id,
        venueId: item.window.venueId,
        venueName: item.venue.name,
        date: String(item.window.date),
        gateOpensAt: formatIsoOffset(item.window.gateOpensAt),
        gateClosesAt: formatIsoOffset(item.window.gateClosesAt),
        staffCheckInFrom: formatIsoOffset(item.window.staffCheckInFrom),
        staffCheckInUntil: formatIsoOffset(item.window.staffCheckInUntil),
        status: windowStatusToJson(item.window.status),
      })),
  }));
}

export function mapMatchCalendarRow(row: {
  match: typeof matches.$inferSelect;
  matchday: typeof matchdays.$inferSelect | null;
  window: typeof matchdayWindows.$inferSelect | null;
  phase: typeof phases.$inferSelect | null;
  venue: typeof venues.$inferSelect | null;
  homeTeam: typeof teams.$inferSelect | null;
  awayTeam: typeof teams.$inferSelect | null;
  homeSchool: typeof schools.$inferSelect | null;
  awaySchool: typeof schools.$inferSelect | null;
}) {
  return {
    matchId: row.match.id,
    competitionId: row.match.competitionId,
    matchdayId: row.match.matchdayId,
    matchdayNumber: row.matchday?.number ?? row.match.roundNumber,
    matchdayLabel: row.matchday?.label ?? row.match.roundLabel,
    windowId: row.match.windowId,
    phaseId: row.match.phaseId,
    phaseKind: (row.phase?.kind as PhaseKind | undefined) ?? null,
    groupId: row.match.groupId,
    kickoffAt: row.match.kickoffAt ? formatIsoOffset(row.match.kickoffAt) : null,
    venueId: row.match.venueId,
    venueName: row.venue?.name ?? null,
    homeTeam: teamPayload(row.homeTeam, row.homeSchool),
    awayTeam: teamPayload(row.awayTeam, row.awaySchool),
    homeScore: row.match.homeScore,
    awayScore: row.match.awayScore,
    status: row.match.status,
    version: row.match.version,
    updatedAt: row.match.updatedAt.toISOString(),
  };
}

function matchSelect() {
  return {
    match: matches,
    matchday: matchdays,
    window: matchdayWindows,
    phase: phases,
    venue: venues,
    homeTeam: homeTeams,
    awayTeam: awayTeams,
    homeSchool: homeSchools,
    awaySchool: awaySchools,
  };
}

function matchJoins(db: ReturnType<typeof getDb>) {
  return db
    .select(matchSelect())
    .from(matches)
    .leftJoin(matchdays, eq(matches.matchdayId, matchdays.id))
    .leftJoin(matchdayWindows, eq(matches.windowId, matchdayWindows.id))
    .leftJoin(phases, eq(matches.phaseId, phases.id))
    .leftJoin(venues, eq(matches.venueId, venues.id))
    .leftJoin(homeTeams, eq(matches.homeTeamId, homeTeams.id))
    .leftJoin(awayTeams, eq(matches.awayTeamId, awayTeams.id))
    .leftJoin(homeSchools, eq(homeTeams.schoolId, homeSchools.id))
    .leftJoin(awaySchools, eq(awayTeams.schoolId, awaySchools.id));
}

export async function listCompetitionMatches(competitionId: string, updatedSinceRaw: string | null) {
  await requirePublishedCompetition(competitionId);
  const updatedSince = parseUpdatedSince(updatedSinceRaw);
  const rows = await matchJoins(getDb()).where(
    updatedSince
      ? and(eq(matches.competitionId, competitionId), gte(matches.updatedAt, updatedSince))
      : eq(matches.competitionId, competitionId),
  );
  return rows.map(mapMatchCalendarRow);
}

export async function getS2SMatch(matchId: string) {
  const [row] = await matchJoins(getDb()).where(eq(matches.id, matchId)).limit(1);
  if (!row) throw new S2SError("MATCH_NOT_FOUND");
  const [competition] = await getDb()
    .select()
    .from(competitions)
    .where(eq(competitions.id, row.match.competitionId))
    .limit(1);
  if (!competition || competition.status !== "published") {
    throw new S2SError("NOT_FOUND");
  }
  return mapMatchCalendarRow(row);
}

export async function getS2SLive(matchId: string) {
  const match = await getS2SMatch(matchId);
  const [full] = await getDb().select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!full) throw new S2SError("MATCH_NOT_FOUND");
  const events = await getDb().select().from(matchEvents).where(eq(matchEvents.matchId, matchId));
  const { isLeonessaRosterS2SEnabled, loadEventPlayerViews, maskPublicLiveEvent } = await import("./roster");
  const rosterS2SEnabled = isLeonessaRosterS2SEnabled();
  const views = rosterS2SEnabled
    ? await loadEventPlayerViews(
        events.flatMap((event) => [event.playerId, event.assistPlayerId, event.playerOutId]).filter((id): id is string => Boolean(id)),
      )
    : new Map();
  return {
    matchId: full.id,
    status: full.status,
    version: full.version,
    clockPeriod: full.clockPeriod,
    elapsedSeconds: full.elapsedSeconds,
    homeScore: full.homeScore,
    awayScore: full.awayScore,
    homePenaltyScore: full.homePenaltyScore,
    awayPenaltyScore: full.awayPenaltyScore,
    updatedAt: full.updatedAt.toISOString(),
    events: events.map((event) =>
      maskPublicLiveEvent({ event, views, rosterS2SEnabled }),
    ),
    calendar: match,
  };
}

export async function getS2SStandings(competitionId: string) {
  const competition = await requirePublishedCompetition(competitionId);
  const teamRows = await getDb().select().from(teams).where(eq(teams.competitionId, competitionId));
  const matchRows = await getDb().select().from(matches).where(eq(matches.competitionId, competitionId));
  const groupRows = await getDb().select().from(groups);
  const byGroup = new Map<string, typeof teamRows>();
  for (const team of teamRows) {
    if (!team.groupId) continue;
    const list = byGroup.get(team.groupId) ?? [];
    list.push(team);
    byGroup.set(team.groupId, list);
  }
  const rules = competition.standingsRules ?? DEFAULT_STANDINGS_RULES;
  return [...byGroup.entries()].map(([groupId, groupTeams]) => {
    const group = groupRows.find((item) => item.id === groupId);
    return {
      groupId,
      groupName: group?.name ?? null,
      rows: computeStandings(
        groupTeams.map((team) => ({ id: team.id, name: team.name })),
        matchRows
          .filter(
            (match) =>
              match.status === "finished" &&
              match.homeTeamId &&
              match.awayTeamId &&
              match.homeScore != null &&
              match.awayScore != null &&
              groupTeams.some((team) => team.id === match.homeTeamId || team.id === match.awayTeamId),
          )
          .map((match) => ({
            homeTeamId: match.homeTeamId as string,
            awayTeamId: match.awayTeamId as string,
            homeScore: match.homeScore as number,
            awayScore: match.awayScore as number,
            status: match.status,
          })),
        rules,
      ),
    };
  });
}

export async function getS2SStats(competitionId: string) {
  await requirePublishedCompetition(competitionId);
  const teamRows = await getDb().select().from(teams).where(eq(teams.competitionId, competitionId));
  const matchRows = await getDb().select().from(matches).where(eq(matches.competitionId, competitionId));
  const { attack, defense } = computeAttackDefense(
    teamRows.map((team) => ({ id: team.id, name: team.name })),
    matchRows,
  );
  const { isLeonessaRosterS2SEnabled, loadEventPlayerViews } = await import("./roster");
  if (!isLeonessaRosterS2SEnabled()) {
    return { attack, defense };
  }
  const events = await getDb()
    .select({ event: matchEvents })
    .from(matchEvents)
    .innerJoin(matches, eq(matchEvents.matchId, matches.id))
    .where(eq(matches.competitionId, competitionId));
  const views = await loadEventPlayerViews(
    events.map((row) => row.event.playerId).filter((id): id is string => Boolean(id)),
  );
  const statEvents = events.map((row) => {
    const view = row.event.playerId ? views.get(row.event.playerId) : undefined;
    const includeId = Boolean(view && (view.isLegacy || view.statsAllowed));
    return {
      type: row.event.type,
      playerId: includeId ? row.event.playerId : null,
      teamId: row.event.teamId,
      publicLabel: view?.matchLabel ?? null,
      isLegacy: view?.isLegacy ?? true,
      statsAllowed: view?.statsAllowed ?? true,
      goalKind: row.event.goalKind,
      shootout: row.event.shootout,
      deletedAt: row.event.deletedAt,
    };
  });
  return {
    attack,
    defense,
    scorers: computeScorers(statEvents),
    cards: computeCards(statEvents),
  };
}
