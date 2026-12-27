import { getDb } from "@/db";
import { competitions, matchdayAwards, matchdays, players, teams } from "@/db/schema";
import { saveMatchdayAward } from "@/lib/admin/cup-actions";
import { requireUser } from "@/lib/auth/guards";
import { canManageContent } from "@/lib/auth/access";
import { AdminRoute } from "../AdminRoute";
import styles from "../admin.module.css";

export default function AdminMvpPage() {
  return (
    <AdminRoute>
      <Content />
    </AdminRoute>
  );
}

async function Content() {
  const user = await requireUser();
  const db = getDb();
  const [cups, playerRows, teamRows, dayRows, rows] = await Promise.all([
    db.select().from(competitions),
    db.select().from(players),
    db.select().from(teams),
    db.select().from(matchdays),
    db.select().from(matchdayAwards),
  ]);
  const visibleCups = cups.filter((cup) => canManageContent(user, cup.cityId));
  const visibleIds = new Set(visibleCups.map((cup) => cup.id));
  const visibleAwards = rows.filter((row) => visibleIds.has(row.competitionId));
  const visibleTeamIds = new Set(teamRows.filter((team) => visibleIds.has(team.competitionId)).map((team) => team.id));
  const visiblePlayers = playerRows.filter((player) => visibleTeamIds.has(player.teamId));
  const teamName = new Map(teamRows.map((team) => [team.id, team.name]));
  const playerName = new Map(playerRows.map((player) => [player.id, player.name]));
  const dayLabel = new Map(dayRows.map((day) => [day.id, day.label]));

  return (
    <section>
      <h1 className={styles.title}>MVP di giornata</h1>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Turno</th>
            <th>Giocatore</th>
            <th>Nota</th>
          </tr>
        </thead>
        <tbody>
          {visibleAwards.map((row) => (
            <tr key={row.id}>
              <td>{row.matchdayId ? dayLabel.get(row.matchdayId) ?? row.roundLabel : row.roundLabel}</td>
              <td>{row.playerId ? playerName.get(row.playerId) : "—"}</td>
              <td>{row.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className={styles.form} action={saveMatchdayAward}>
        <label className={styles.label}>
          ID esistente
          <input className={styles.input} name="id" />
        </label>
        <label className={styles.label}>
          Coppa
          <select className={styles.select} name="competitionId" required>
            {visibleCups.map((cup) => (
              <option key={cup.id} value={cup.id}>
                {cup.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.label}>
          Giornata
          <select className={styles.select} name="matchdayId">
            <option value="">— testo libero sotto —</option>
            {dayRows
              .filter((day) => visibleIds.has(day.competitionId))
              .map((day) => (
                <option key={day.id} value={day.id}>
                  {day.label} (#{day.number})
                </option>
              ))}
          </select>
        </label>
        <label className={styles.label}>
          Turno (solo se non collegato a una giornata)
          <input className={styles.input} name="roundLabel" />
        </label>
        <label className={styles.label}>
          Giocatore
          <select className={styles.select} name="playerId">
            <option value="">—</option>
            {visiblePlayers.map((player) => (
              <option key={player.id} value={player.id}>
                {player.name} ({teamName.get(player.teamId)})
              </option>
            ))}
          </select>
        </label>
        <label className={styles.label}>
          Nota
          <input className={styles.input} name="note" />
        </label>
        <button className={styles.button} type="submit">
          Salva MVP
        </button>
      </form>
    </section>
  );
}
