import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  competitions,
  playerAccountLinks,
  players,
  teams,
} from "@/db/schema";
import { revalidatePlayerSurfacesImmediate } from "@/lib/admin/revalidate";
import {
  asBlobQueueDb,
  deleteBlobOrQueue,
  uploadPlayerPhoto,
  type BlobDeleteFn,
  type BlobPutFn,
} from "@/lib/blob-photos";
import { enqueueLeonessaPlayerVisibilityUpdated } from "@/lib/integrations/enqueue";
import { deliverDueOutbox } from "@/lib/integrations/deliver";
import { loadPreferencesByExternalUserIds, prefsForExternalUser } from "@/lib/player-preferences";
import { resolvePublicPlayerView } from "@/lib/player-visibility";

export class PhotoNotAllowedError extends Error {
  constructor(message = "Caricamento foto non consentito.") {
    super(message);
    this.name = "PhotoNotAllowedError";
  }
}

async function linkedPlayers(playerAccountId: string) {
  const links = await getDb()
    .select()
    .from(playerAccountLinks)
    .where(
      and(eq(playerAccountLinks.playerAccountId, playerAccountId), eq(playerAccountLinks.status, "linked")),
    );
  if (links.length === 0) return [];
  return getDb()
    .select({ player: players, competitionId: competitions.id, editionId: competitions.editionId })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(
      inArray(
        players.externalUserId,
        links.map((link) => link.externalUserId),
      ),
    );
}

export async function uploadLinkedPlayerPhoto(input: {
  playerAccountId: string;
  bytes: Uint8Array;
  putBlob?: BlobPutFn;
  deleteBlob?: BlobDeleteFn;
}) {
  const rows = await linkedPlayers(input.playerAccountId);
  if (rows.length === 0) throw new PhotoNotAllowedError("Account non collegato.");
  const prefsMap = await loadPreferencesByExternalUserIds(
    rows.map((row) => row.player.externalUserId).filter((id): id is string => Boolean(id)),
  );
  const allowed = rows.filter((row) => {
    const view = resolvePublicPlayerView(
      row.player,
      prefsForExternalUser(prefsMap, row.player.externalUserId),
    );
    return (
      row.player.consentPhoto &&
      row.player.consentChannels &&
      row.player.majorityState !== "majority_review_pending" &&
      !row.player.visibilityHold &&
      !row.player.erasedAt &&
      !row.player.revokedAt &&
      prefsForExternalUser(prefsMap, row.player.externalUserId).showPhoto === true &&
      view.visibleInRoster
    );
  });
  if (allowed.length === 0) throw new PhotoNotAllowedError();

  const uploaded: { playerId: string; url: string; pathname: string }[] = [];
  for (const row of allowed) {
    const stored = await uploadPlayerPhoto({
      playerId: row.player.id,
      bytes: input.bytes,
      putBlob: input.putBlob,
    });
    if (row.player.photoBlobUrl || row.player.photoBlobPathname) {
      await deleteBlobOrQueue({
        db: asBlobQueueDb(getDb()),
        url: row.player.photoBlobUrl,
        pathname: row.player.photoBlobPathname,
        deleteBlob: input.deleteBlob,
      });
    }
    await getDb()
      .update(players)
      .set({
        photoBlobUrl: stored.url,
        photoBlobPathname: stored.pathname,
        version: sql`${players.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(players.id, row.player.id));
    uploaded.push({ playerId: row.player.id, url: stored.url, pathname: stored.pathname });
  }
  await notifyPhotoChange(rows.map((row) => row.player.id));
  return uploaded;
}

export async function removeLinkedPlayerPhoto(input: {
  playerAccountId: string;
  deleteBlob?: BlobDeleteFn;
}) {
  const rows = await linkedPlayers(input.playerAccountId);
  for (const row of rows) {
    await deleteBlobOrQueue({
      db: asBlobQueueDb(getDb()),
      url: row.player.photoBlobUrl,
      pathname: row.player.photoBlobPathname,
      deleteBlob: input.deleteBlob,
    });
    await getDb()
      .update(players)
      .set({
        photoBlobUrl: null,
        photoBlobPathname: null,
        version: sql`${players.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(players.id, row.player.id));
  }
  await notifyPhotoChange(rows.map((row) => row.player.id));
}

async function notifyPhotoChange(playerIds: string[]) {
  if (playerIds.length === 0) return;
  const rows = await getDb()
    .select({ player: players, competitionId: competitions.id, editionId: competitions.editionId })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(inArray(players.id, playerIds));
  const teamIds = [...new Set(rows.map((row) => row.player.teamId))];
  const competitionIds = [...new Set(rows.map((row) => row.competitionId))];
  for (const competitionId of competitionIds) {
    await revalidatePlayerSurfacesImmediate({
      competitionId,
      teamIds,
      playerIds,
    });
  }
  const prefsMap = await loadPreferencesByExternalUserIds(
    rows.map((row) => row.player.externalUserId).filter((id): id is string => Boolean(id)),
  );
  for (const row of rows) {
    const view = resolvePublicPlayerView(
      row.player,
      prefsForExternalUser(prefsMap, row.player.externalUserId),
    );
    await enqueueLeonessaPlayerVisibilityUpdated(getDb(), {
      playerId: row.player.id,
      competitionId: row.competitionId,
      teamId: row.player.teamId,
      editionId: row.editionId,
      visible: view.visibleInRoster,
      version: row.player.version,
    });
  }
  try {
    await deliverDueOutbox(10);
  } catch {
    // opportunistic
  }
}
