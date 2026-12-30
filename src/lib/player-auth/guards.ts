import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { isPlayerAccountsEnabled } from "@/lib/integrations/flags";
import { getCurrentPlayer, type PlayerSessionAccount } from "./session";

export function assertPlayerAccountsEnabled() {
  if (!isPlayerAccountsEnabled()) notFound();
}

export async function requirePlayer(): Promise<PlayerSessionAccount> {
  await connection();
  assertPlayerAccountsEnabled();
  const player = await getCurrentPlayer();
  if (!player) {
    redirect("/area-giocatore/login");
  }
  return player;
}
