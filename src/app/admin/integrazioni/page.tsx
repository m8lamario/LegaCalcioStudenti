import { retryFailedIntegrations, sendIntegrationBacklog } from "@/lib/admin/integration-actions";
import { canRunGlobalIntegrationActions, canViewIntegrations } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/guards";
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
  const user = await requireUser();
  if (!canViewIntegrations(user)) {
    return <p className={styles.error}>Il refertista non gestisce le integrazioni.</p>;
  }
  const flags = integrationFlagSnapshot();
  const canRunGlobal = canRunGlobalIntegrationActions(user);
  const rows = await listOutbox(100, user.role === "admin" ? undefined : { cityIds: user.cityIds });

  return (
    <section>
      <h1 className={styles.title}>Integrazioni</h1>
      <p className={styles.message}>
        Flag spenti di default. Nessun segreto è mostrato. Gli invii partono solo dopo azione admin o
        comando live della console. Nessun cron.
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
          <tr>
            <td>LCS_PASS_SYNC_ENABLED</td>
            <td>{flags.lcsPassSync ? "acceso" : "spento"}</td>
            <td>{flags.lcsPassBaseUrlConfigured && flags.lcsPassSecretConfigured ? "url+segreto" : "mancante"}</td>
          </tr>
          <tr>
            <td>LEONESSA_S2S_ENABLED</td>
            <td>{flags.leonessaS2S ? "acceso" : "spento"}</td>
            <td>{flags.inboundSecretsConfigured ? "segreti" : "mancante"}</td>
          </tr>
          <tr>
            <td>LEONESSA_WEBHOOKS_ENABLED</td>
            <td>{flags.leonessaWebhooks ? "acceso" : "spento"}</td>
            <td>
              {flags.leonessaWebhookUrlConfigured && flags.leonessaWebhookSecretConfigured
                ? "url+segreto"
                : "mancante"}
            </td>
          </tr>
        </tbody>
      </table>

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
