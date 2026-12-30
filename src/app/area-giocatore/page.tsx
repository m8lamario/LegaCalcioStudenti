import { Suspense } from "react";
import { connection } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  competitions,
  playerAccountLinks,
  players,
  teams,
} from "@/db/schema";
import { requirePlayer } from "@/lib/player-auth/guards";
import { getPlayerPreferences } from "@/lib/player-auth/preferences";
import {
  saveAreaGiocatorePreferences,
  unlinkPlayerAccountAction,
} from "@/lib/player-auth/actions";
import { maskedJerseyLabel, extractInitials } from "@/lib/player-visibility";
import styles from "@/app/admin/admin.module.css";
import { OtpForm } from "./OtpForm";

export default function AreaGiocatorePage() {
  return (
    <Suspense fallback={<p className={styles.message}>Caricamento…</p>}>
      <AreaGiocatoreContent />
    </Suspense>
  );
}

async function AreaGiocatoreContent() {
  await connection();
  const account = await requirePlayer();
  const prefs = await getPlayerPreferences(account.id);
  const [link] = await getDb()
    .select()
    .from(playerAccountLinks)
    .where(and(eq(playerAccountLinks.playerAccountId, account.id), eq(playerAccountLinks.status, "linked")))
    .limit(1);

  const imported = await getDb()
    .select({
      player: players,
      teamName: teams.name,
      editionId: players.editionId,
    })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(and(isNull(players.erasedAt), isNull(players.revokedAt)));

  const otpOptions = imported
    .filter((row) => row.player.registrationId && row.editionId)
    .map((row) => ({
      registrationId: row.player.registrationId as string,
      editionId: row.editionId as string,
      label: `${maskedJerseyLabel(row.player.number, extractInitials(row.player))} · ${row.teamName}`,
    }));

  return (
    <section className={styles.main}>
      <h1 className={styles.title}>Area giocatore</h1>
      <p className={styles.message}>Accesso isolato dagli account admin/staff. Preferenze default tutte off.</p>
      <p>Email: {account.email}</p>
      <p>Stato collegamento: {link ? "collegato" : "non collegato"}</p>

      <h2>Preferenze</h2>
      <form className={styles.form} action={saveAreaGiocatorePreferences}>
        <label className={styles.label}>
          <input type="checkbox" name="showPublicProfile" defaultChecked={prefs.showPublicProfile} /> Profilo pubblico
        </label>
        <label className={styles.label}>
          <input type="checkbox" name="showStats" defaultChecked={prefs.showStats} /> Statistiche
        </label>
        <label className={styles.label}>
          <input type="checkbox" name="showPhoto" defaultChecked={prefs.showPhoto} /> Foto
        </label>
        <button className={styles.button} type="submit">
          Salva preferenze
        </button>
      </form>

      <h2>Foto profilo</h2>
      <form className={styles.form} action="/api/player/photo" method="post" encType="multipart/form-data">
        <input className={styles.input} type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
        <button className={styles.button} type="submit">
          Carica foto
        </button>
      </form>
      <form className={styles.form} action="/api/player/photo" method="post">
        <input type="hidden" name="_method" value="delete" />
      </form>
      <form action="/api/player/photo" method="post">
        <button className={styles.danger} formAction="/api/player/photo" formMethod="delete" type="submit">
          Rimuovi foto
        </button>
      </form>

      {!link ? (
        <>
          <h2>Collega iscrizione (OTP)</h2>
          <OtpForm options={otpOptions} />
        </>
      ) : (
        <form action={unlinkPlayerAccountAction}>
          <button className={styles.danger} type="submit">
            Scollega account
          </button>
        </form>
      )}

      <form action="/api/player/logout" method="post">
        <button className={styles.logout} type="submit">
          Esci
        </button>
      </form>
    </section>
  );
}
