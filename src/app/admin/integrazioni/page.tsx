import Link from "next/link";
import { connection } from "next/server";
import { eq } from "drizzle-orm";
import { retryFailedIntegrations, sendIntegrationBacklog } from "@/lib/admin/integration-actions";
import { revokeLeonessaStaffActor, saveLeonessaStaffActor } from "@/lib/admin/staff-actors-actions";
import { canRunGlobalIntegrationActions, canViewIntegrations } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/guards";
import { getDb } from "@/db";
import { leonessaStaffActors, pendingBlobDeletions, users } from "@/db/schema";
import { integrationFlagSnapshot } from "@/lib/integrations/flags";
import { listOutbox } from "@/lib/integrations/outbox";
import { AdminRoute } from "../AdminRoute";
import styles from "../admin.module.css";

export default function AdminIntegrationsPage() {
  return (
    <AdminRoute>
      <Content />
    </AdminRoute>
  );
}

async function Content() {
  await connection();
  const user = await requireUser();
  if (!canViewIntegrations(user)) {
    return <p className={styles.error}>Il refertista non gestisce le integrazioni.</p>;
  }
  const flags = integrationFlagSnapshot();
  const canRunGlobal = canRunGlobalIntegrationActions(user);
  const rows = await listOutbox(100, user.role === "admin" ? undefined : { cityIds: user.cityIds });
  const pendingBlobs = await getDb().select().from(pendingBlobDeletions);
  const actors = await getDb()
    .select({ actor: leonessaStaffActors, user: users })
    .from(leonessaStaffActors)
    .innerJoin(users, eq(leonessaStaffActors.userId, users.id));
  const staffUsers = await getDb().select().from(users);

  const flagRows: Array<[string, boolean, string]> = [
    ["LCS_PASS_SYNC_ENABLED", flags.lcsPassSync, flags.lcsPassBaseUrlConfigured && flags.lcsPassSecretConfigured ? "url+segreto" : "mancante"],
    ["LEONESSA_S2S_ENABLED", flags.leonessaS2S, flags.inboundSecretsConfigured ? "segreti" : "mancante"],
    ["LEONESSA_WEBHOOKS_ENABLED", flags.leonessaWebhooks, flags.leonessaWebhookUrlConfigured && flags.leonessaWebhookSecretConfigured ? "url+segreto" : "mancante"],
    ["PIATTAFORMA_LCS_EVENTS_ENABLED", flags.piattaformaLcsEvents, flags.inboundSecretsConfigured ? "segreti inbound" : "mancante"],
    ["PIATTAFORMA_LCS_IMPORT_ENABLED", flags.piattaformaLcsImport, flags.piattaformaLcsBaseUrlConfigured && flags.piattaformaLcsSecretConfigured ? "url+segreto" : "mancante"],
    ["PLAYER_ACCOUNTS_ENABLED", flags.playerAccounts, "—"],
    ["PLAYER_PROFILES_ENABLED", flags.playerProfiles, "—"],
    ["LEONESSA_ROSTER_S2S_ENABLED", flags.leonessaRosterS2S, "—"],
    ["LEONESSA_LIVE_COMMANDS_ENABLED", flags.leonessaLiveCommands, "—"],
    ["LEONESSA_STAFF_LIVE_S2S_ENABLED", flags.leonessaStaffLiveS2S, "—"],
    ["LEONESSA_FANTASY_S2S_ENABLED", flags.leonessaFantasyS2S, "—"],
    ["OUTBOX_RETRY_CRON_ENABLED", flags.outboxRetryCron, "—"],
  ];

  return (
    <section>
      <h1 className={styles.title}>Integrazioni</h1>
      <p className={styles.message}>
        Flag spenti di default. Nessun segreto è mostrato. Import rose:{" "}
        <Link href="/admin/import-rose">/admin/import-rose</Link>.
      </p>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Flag</th>
            <th>Stato</th>
            <th>Config</th>
          </tr>
        </thead>
        <tbody>
          {flagRows.map(([name, on, config]) => (
            <tr key={name}>
              <td>{name}</td>
              <td>{on ? "acceso" : "spento"}</td>
              <td>{config}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Cancellazioni Blob in coda</h2>
      <p className={styles.message}>
        {pendingBlobs.length === 0
          ? "Nessuna pending_blob_deletions."
          : `${pendingBlobs.length} pathname in attesa di retry.`}
      </p>
      {pendingBlobs.length > 0 ? (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Pathname</th>
              <th>Tentativi</th>
              <th>Errore</th>
            </tr>
          </thead>
          <tbody>
            {pendingBlobs.map((row) => (
              <tr key={row.id}>
                <td>{row.pathname ?? row.blobUrl.slice(0, 48)}</td>
                <td>{row.attempts}</td>
                <td>{row.lastError ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {user.role === "admin" ? (
        <>
          <h2>Mapping staff Leonessa</h2>
          <p className={styles.message}>
            1:1 attivo tra <code>leonessaStaffId</code> e utente locale con gestione partite.
          </p>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>leonessaStaffId</th>
                <th>Utente</th>
                <th>Etichetta</th>
                <th>Stato</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {actors.map(({ actor, user: mapped }) => (
                <tr key={actor.id}>
                  <td>{actor.leonessaStaffId}</td>
                  <td>{mapped.email}</td>
                  <td>{actor.label ?? "—"}</td>
                  <td>{actor.revokedAt ? "revocato" : "attivo"}</td>
                  <td>
                    {!actor.revokedAt ? (
                      <form action={revokeLeonessaStaffActor}>
                        <input type="hidden" name="id" value={actor.id} />
                        <button className={styles.danger} type="submit">
                          Revoca
                        </button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <form className={styles.form} action={saveLeonessaStaffActor}>
            <label className={styles.label}>
              leonessaStaffId
              <input className={styles.input} name="leonessaStaffId" required />
            </label>
            <label className={styles.label}>
              Utente locale
              <select className={styles.select} name="userId" required>
                {staffUsers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.email} ({item.role})
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.label}>
              Etichetta
              <input className={styles.input} name="label" />
            </label>
            <button className={styles.button} type="submit">
              Salva mapping
            </button>
          </form>
        </>
      ) : null}

      {canRunGlobal ? (
        <div className={styles.row}>
          <form action={retryFailedIntegrations}>
            <button className={styles.button} type="submit">
              Riprova invii falliti
            </button>
          </form>
          <form action={sendIntegrationBacklog}>
            <input type="hidden" name="target" value="lcs_pass" />
            <button className={styles.button} type="submit">
              Invia arretrati lcs-pass
            </button>
          </form>
          <form action={sendIntegrationBacklog}>
            <input type="hidden" name="target" value="leonessa_app" />
            <button className={styles.button} type="submit">
              Invia arretrati leonessa
            </button>
          </form>
        </div>
      ) : (
        <p className={styles.message}>
          Vedi solo la coda delle tue città. Riprova e invio arretrati sono riservati all&apos;admin.
        </p>
      )}

      <table className={styles.table}>
        <thead>
          <tr>
            <th>Target</th>
            <th>Kind</th>
            <th>Aggregato</th>
            <th>Versione</th>
            <th>Stato</th>
            <th>Tentativi</th>
            <th>Errore</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.target}</td>
              <td>{row.kind}</td>
              <td>
                {row.aggregateType}:{row.aggregateId.slice(0, 8)}
              </td>
              <td>{row.sourceVersion ?? "—"}</td>
              <td>{row.status}</td>
              <td>{row.attempts}</td>
              <td>{row.lastErrorCode ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

