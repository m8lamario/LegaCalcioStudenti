import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  competitions,
  playerAccountLinks,
  playerPreferences,
  players,
  teams,
} from "@/db/schema";
import { revalidatePlayerSurfacesImmediate } from "@/lib/admin/revalidate";
import { enqueueLeonessaPlayerVisibilityUpdated } from "@/lib/integrations/enqueue";
import { deliverDueOutbox } from "@/lib/integrations/deliver";
import { DEFAULT_PLAYER_PREFS, resolvePublicPlayerView } from "@/lib/player-visibility";
import { loadPreferencesByExternalUserIds, prefsForExternalUser } from "@/lib/player-preferences";

export async function getPlayerPreferences(playerAccountId: string) {
  const [row] = await getDb()
    .select()
    .from(playerPreferences)
    .where(eq(playerPreferences.playerAccountId, playerAccountId))
    .limit(1);
  return row ?? { playerAccountId, ...DEFAULT_PLAYER_PREFS, updatedAt: new Date() };
}

export async function savePlayerPreferences(input: {
  playerAccountId: string;
  showPublicProfile: boolean;
  showStats: boolean;
  showPhoto: boolean;
}) {
  const now = new Date();
  await getDb()
    .insert(playerPreferences)
    .values({
      playerAccountId: input.playerAccountId,
      showPublicProfile: input.showPublicProfile,
      showStats: input.showStats,
      showPhoto: input.showPhoto,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: playerPreferences.playerAccountId,
      set: {
        showPublicProfile: input.showPublicProfile,
        showStats: input.showStats,
        showPhoto: input.showPhoto,
        updatedAt: now,
      },
    });
  const links = await getDb()
    .select()
    .from(playerAccountLinks)
    .where(
      and(eq(playerAccountLinks.playerAccountId, input.playerAccountId), eq(playerAccountLinks.status, "linked")),
    );
  const externalIds = links.map((link) => link.externalUserId);
  if (externalIds.length === 0) return;
  const rows = await getDb()
    .select({ player: players, competitionId: competitions.id, editionId: competitions.editionId })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(inArray(players.externalUserId, externalIds));
  if (rows.length === 0) return;
  const ids = rows.map((row) => row.player.id);
  await getDb()
    .update(players)
    .set({ version: sql`${players.version} + 1`, updatedAt: now })
    .where(inArray(players.id, ids));
  const teamIds = [...new Set(rows.map((row) => row.player.teamId))];
  const competitionIds = [...new Set(rows.map((row) => row.competitionId))];
  for (const competitionId of competitionIds) {
    await revalidatePlayerSurfacesImmediate({
      competitionId,
      teamIds,
      playerIds: ids,
    });
  }
  const prefsMap = await loadPreferencesByExternalUserIds(externalIds);
  for (const row of rows) {
    const view = resolvePublicPlayerView(
      { ...row.player, version: row.player.version + 1 },
      prefsForExternalUser(prefsMap, row.player.externalUserId),
    );
    await enqueueLeonessaPlayerVisibilityUpdated(getDb(), {
      playerId: row.player.id,
      competitionId: row.competitionId,
      teamId: row.player.teamId,
      editionId: row.editionId,
      visible: view.visibleInRoster,
      version: row.player.version + 1,
    });
  }
  try {
    await deliverDueOutbox(10);
  } catch {
    // opportunistic
  }
}
