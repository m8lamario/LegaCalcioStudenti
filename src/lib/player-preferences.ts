import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { playerAccountLinks, playerPreferences } from "@/db/schema";
import { DEFAULT_PLAYER_PREFS, type PlayerPrefsInput } from "@/lib/player-visibility";

export async function loadPreferencesByExternalUserIds(
  externalUserIds: string[],
): Promise<Map<string, PlayerPrefsInput>> {
  const ids = [...new Set(externalUserIds.filter(Boolean))];
  const map = new Map<string, PlayerPrefsInput>();
  if (ids.length === 0) return map;

  const rows = await getDb()
    .select({
      externalUserId: playerAccountLinks.externalUserId,
      showPublicProfile: playerPreferences.showPublicProfile,
      showStats: playerPreferences.showStats,
      showPhoto: playerPreferences.showPhoto,
    })
    .from(playerAccountLinks)
    .innerJoin(
      playerPreferences,
      eq(playerAccountLinks.playerAccountId, playerPreferences.playerAccountId),
    )
    .where(
      and(inArray(playerAccountLinks.externalUserId, ids), eq(playerAccountLinks.status, "linked")),
    );

  for (const row of rows) {
    map.set(row.externalUserId, {
      showPublicProfile: row.showPublicProfile,
      showStats: row.showStats,
      showPhoto: row.showPhoto,
    });
  }
  return map;
}

export function prefsForExternalUser(
  map: Map<string, PlayerPrefsInput>,
  externalUserId: string | null | undefined,
): PlayerPrefsInput {
  if (!externalUserId) return DEFAULT_PLAYER_PREFS;
  return map.get(externalUserId) ?? DEFAULT_PLAYER_PREFS;
}
