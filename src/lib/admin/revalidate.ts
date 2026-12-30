import { revalidateTag } from "next/cache";
import { eq, inArray, or } from "drizzle-orm";
import { getDb } from "@/db";
import { competitions, matches, schools, teams } from "@/db/schema";
import {
  cacheTags,
  cupTag,
  IMMEDIATE_CACHE_EXPIRE,
  liveActiveTag,
  liveMatchTag,
  matchTag,
  playerTag,
  schoolTag,
  standingsTag,
  teamTag,
} from "@/lib/cache-tags";
import { invalidateLiveMemory } from "@/lib/live/memory-cache";

export type CacheExpireProfile = "max" | { expire: number };

function expireProfile(immediate: boolean | undefined): CacheExpireProfile {
  return immediate ? IMMEDIATE_CACHE_EXPIRE : "max";
}

export function revalidateTagImmediate(tag: string) {
  revalidateTag(tag, IMMEDIATE_CACHE_EXPIRE);
}

export async function revalidatePublic(immediate = false) {
  const profile = expireProfile(immediate);
  revalidateTag(cacheTags.home, profile);
  revalidateTag(cacheTags.site, profile);
  revalidateTag(cacheTags.competitions, profile);
  revalidateTag(cacheTags.posts, profile);
  revalidateTag(cacheTags.partners, profile);
}

export async function revalidateCupById(
  competitionId: string | null | undefined,
  extra?: {
    matchId?: string | null;
    matchIds?: string[];
    teamIds?: string[];
    schoolSlugs?: string[];
    playerIds?: string[];
    immediate?: boolean;
  },
) {
  const immediate = extra?.immediate ?? false;
  const profile = expireProfile(immediate);
  await revalidatePublic(immediate);
  if (!competitionId) return;

  const db = getDb();
  const [cup] = await db
    .select({ slug: competitions.slug })
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);
  if (!cup) return;

  revalidateTag(cupTag(cup.slug), profile);
  revalidateTag(standingsTag(cup.slug), profile);

  const matchIds = [
    ...new Set(
      [extra?.matchId, ...(extra?.matchIds ?? [])].filter((id): id is string => Boolean(id)),
    ),
  ];
  for (const matchId of matchIds) {
    revalidateTag(matchTag(matchId), profile);
  }

  const teamIds = extra?.teamIds?.filter(Boolean) ?? [];
  if (teamIds.length > 0) {
    const teamRows = await db
      .select({ slug: teams.slug, schoolId: teams.schoolId })
      .from(teams)
      .where(inArray(teams.id, teamIds));
    for (const team of teamRows) {
      revalidateTag(teamTag(cup.slug, team.slug), profile);
    }
    const schoolIds = teamRows.map((row) => row.schoolId).filter(Boolean);
    if (schoolIds.length > 0) {
      const schoolRows = await db
        .select({ slug: schools.slug })
        .from(schools)
        .where(inArray(schools.id, schoolIds));
      for (const school of schoolRows) {
        revalidateTag(schoolTag(school.slug), profile);
      }
    }
  }

  for (const slug of extra?.schoolSlugs ?? []) {
    revalidateTag(schoolTag(slug), profile);
  }

  for (const playerId of extra?.playerIds ?? []) {
    revalidateTag(playerTag(playerId), profile);
  }
}

export function revalidateLive(matchId: string, immediate = false) {
  invalidateLiveMemory(matchId);
  const profile = expireProfile(immediate);
  revalidateTag(liveMatchTag(matchId), profile);
  revalidateTag(liveActiveTag, profile);
}

export async function revalidatePlayerSurfacesImmediate(input: {
  competitionId: string | null;
  teamIds: string[];
  playerIds: string[];
  matchIds?: string[];
}) {
  let matchIds = input.matchIds ?? [];
  if (matchIds.length === 0 && input.teamIds.length > 0) {
    const rows = await getDb()
      .select({ id: matches.id })
      .from(matches)
      .where(or(inArray(matches.homeTeamId, input.teamIds), inArray(matches.awayTeamId, input.teamIds)));
    matchIds = rows.map((row) => row.id);
  }

  await revalidateCupById(input.competitionId, {
    teamIds: input.teamIds,
    matchIds,
    playerIds: input.playerIds,
    immediate: true,
  });
  for (const matchId of matchIds) {
    revalidateLive(matchId, true);
  }
}
