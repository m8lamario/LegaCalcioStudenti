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
import { createPiattaformaClient, type PiattaformaLcsClient } from "@/lib/piattaforma-lcs/client";
import { resolvePublicPlayerView } from "@/lib/player-visibility";
import { DEFAULT_PLAYER_PREFS } from "@/lib/player-visibility";

export async function activateLink(input: {
  playerAccountId: string;
  externalUserId: string;
  editionId?: string | null;
}) {
  const now = new Date();
  await getDb()
    .insert(playerPreferences)
    .values({
      playerAccountId: input.playerAccountId,
      ...DEFAULT_PLAYER_PREFS,
    })
    .onConflictDoNothing();
  const [existing] = await getDb()
    .select()
    .from(playerAccountLinks)
    .where(
      and(
        eq(playerAccountLinks.playerAccountId, input.playerAccountId),
        eq(playerAccountLinks.externalUserId, input.externalUserId),
      ),
    )
    .limit(1);
  if (existing) {
    await getDb()
      .update(playerAccountLinks)
      .set({ status: "linked", linkedAt: existing.linkedAt ?? now, revokedAt: null, editionId: input.editionId ?? existing.editionId })
      .where(eq(playerAccountLinks.id, existing.id));
    return;
  }
  await getDb().insert(playerAccountLinks).values({
    playerAccountId: input.playerAccountId,
    externalUserId: input.externalUserId,
    editionId: input.editionId ?? null,
    status: "linked",
    linkedAt: now,
  });
}

export async function autoMatchAfterVerify(input: {
  playerAccountId: string;
  email: string;
  client?: PiattaformaLcsClient;
}) {
  const client = input.client ?? createPiattaformaClient();
  const cups = await getDb()
    .select({ id: competitions.id, editionId: competitions.editionId })
    .from(competitions)
    .where(sql`${competitions.editionId} is not null`);
  const linked: string[] = [];
  for (const cup of cups) {
    if (!cup.editionId) continue;
    try {
      const result = await client.matchAccount({
        leagueAccountId: input.playerAccountId,
        editionId: cup.editionId,
        email: input.email,
        emailVerified: true,
      });
      if (result.result === "linked") {
        await activateLink({
          playerAccountId: input.playerAccountId,
          externalUserId: result.externalUserId,
          editionId: cup.editionId,
        });
        linked.push(result.externalUserId);
        break;
      }
    } catch {
      // match is best-effort; OTP remains available
    }
  }
  return linked;
}

export async function unlinkPlayerAccount(input: {
  playerAccountId: string;
  client?: PiattaformaLcsClient;
}) {
  const [link] = await getDb()
    .select()
    .from(playerAccountLinks)
    .where(
      and(eq(playerAccountLinks.playerAccountId, input.playerAccountId), eq(playerAccountLinks.status, "linked")),
    )
    .limit(1);
  if (!link) return { ok: true as const, changed: false };
  const now = new Date();
  await getDb()
    .update(playerAccountLinks)
    .set({ status: "revoked", revokedAt: now })
    .where(eq(playerAccountLinks.id, link.id));
  try {
    const client = input.client ?? createPiattaformaClient();
    await client.unlinkAccount({
      leagueAccountId: input.playerAccountId,
      externalUserId: link.externalUserId,
    });
  } catch {
    // local revoke still stands; inbound ACCOUNT_LINK_REVOKED is idempotent
  }
  await bumpLinkedPlayersAndNotify(link.externalUserId);
  return { ok: true as const, changed: true };
}

export async function bumpLinkedPlayersAndNotify(externalUserId: string) {
  const rows = await getDb()
    .select({ player: players, competitionId: competitions.id, editionId: competitions.editionId })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(eq(players.externalUserId, externalUserId));
  if (rows.length === 0) return;
  const ids = rows.map((row) => row.player.id);
  await getDb()
    .update(players)
    .set({ version: sql`${players.version} + 1`, updatedAt: new Date() })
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
  for (const row of rows) {
    const view = resolvePublicPlayerView(row.player, DEFAULT_PLAYER_PREFS);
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
