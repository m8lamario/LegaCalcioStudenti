import { connection } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { competitions, players, schools, teams } from "@/db/schema";
import { assertAdmin, requireUser } from "@/lib/auth/guards";
import { isRosterImportUnblocked } from "@/lib/integrations/flags";
import { AdminRoute } from "../AdminRoute";
import styles from "../admin.module.css";
import { ImportRoseForm } from "./ImportRoseForm";

export default function AdminImportRosePage() {
  return (
    <AdminRoute>
      <Content />
    </AdminRoute>
  );
}

async function Content() {
  await connection();
  const user = await requireUser();
  assertAdmin(user);
  const enabled = isRosterImportUnblocked();
  const db = getDb();
  const [cups, teamRows, schoolRows, imported] = await Promise.all([
    db.select({ id: competitions.id, name: competitions.name, editionId: competitions.editionId }).from(competitions),
    db
      .select({
        id: teams.id,
        name: teams.name,
        competitionId: teams.competitionId,
        externalTeamId: teams.externalTeamId,
      })
      .from(teams),
    db.select({ id: schools.id, name: schools.name }).from(schools),
    db
      .select({
        id: players.id,
        name: players.name,
        registrationId: players.registrationId,
        teamId: players.teamId,
      })
      .from(players)
      .where(sql`${players.registrationId} is not null and ${players.erasedAt} is null`),
  ]);

  return (
    <section>
      <h1 className={styles.title}>Import rose</h1>
      {!enabled ? (
        <p className={styles.error}>
          Import bloccato. Accendere <code>PIATTAFORMA_LCS_EVENTS_ENABLED</code> e{" "}
          <code>PIATTAFORMA_LCS_IMPORT_ENABLED</code> prima di importare nuove squadre o rose. Gli eventi ecosistema
          devono essere attivi, altrimenti le revoche di consenso non arrivano.
        </p>
      ) : (
        <ImportRoseForm
          competitions={cups}
          teams={teamRows}
          schools={schoolRows}
          importedPlayers={imported}
        />
      )}
    </section>
  );
}
