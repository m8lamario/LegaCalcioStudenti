"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { players } from "@/db/schema";
import { createPiattaformaClient } from "@/lib/piattaforma-lcs/client";
import { requirePlayer } from "./guards";
import { activateLink, unlinkPlayerAccount } from "./links";
import { savePlayerPreferences } from "./preferences";

export async function saveAreaGiocatorePreferences(form: FormData) {
  const player = await requirePlayer();
  await savePlayerPreferences({
    playerAccountId: player.id,
    showPublicProfile: form.get("showPublicProfile") === "on",
    showStats: form.get("showStats") === "on",
    showPhoto: form.get("showPhoto") === "on",
  });
  revalidatePath("/area-giocatore");
}

export async function requestPlayerOtpAction(form: FormData) {
  const player = await requirePlayer();
  const registrationId = String(form.get("registrationId") ?? "");
  const [row] = await getDb()
    .select({ editionId: players.editionId })
    .from(players)
    .where(eq(players.registrationId, registrationId))
    .limit(1);
  const editionId = String(form.get("editionId") ?? row?.editionId ?? "");
  const client = createPiattaformaClient();
  return client.requestOtp({
    leagueAccountId: player.id,
    registrationId,
    editionId,
  });
}

export async function verifyPlayerOtpAction(form: FormData) {
  const player = await requirePlayer();
  const challengeId = String(form.get("challengeId") ?? "");
  const code = String(form.get("code") ?? "");
  const editionId = String(form.get("editionId") ?? "") || null;
  const client = createPiattaformaClient();
  const result = await client.verifyOtp({
    leagueAccountId: player.id,
    challengeId,
    code,
  });
  if (result.linked) {
    await activateLink({
      playerAccountId: player.id,
      externalUserId: result.externalUserId,
      editionId,
    });
  }
  revalidatePath("/area-giocatore");
  return result;
}

export async function unlinkPlayerAccountAction() {
  const player = await requirePlayer();
  await unlinkPlayerAccount({ playerAccountId: player.id });
  revalidatePath("/area-giocatore");
}
