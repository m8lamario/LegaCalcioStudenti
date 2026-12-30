"use client";

import { useState, useTransition } from "react";
import {
  applyRosterImport,
  previewRosterImport,
  reconcileRosterAction,
  unackImportedPlayerAction,
} from "@/lib/admin/import-actions";
import styles from "../admin.module.css";

type Preview = Awaited<ReturnType<typeof previewRosterImport>>;

export function ImportRoseForm({
  competitions,
  teams,
  schools,
  importedPlayers,
}: {
  competitions: { id: string; name: string; editionId: string | null }[];
  teams: { id: string; name: string; competitionId: string; externalTeamId: string | null }[];
  schools: { id: string; name: string }[];
  importedPlayers: { id: string; name: string; registrationId: string | null; teamId: string }[];
}) {
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mappings, setMappings] = useState<Record<string, { localTeamId: string; create: boolean; schoolId: string }>>(
    {},
  );

  return (
    <div>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          start(async () => {
            setError(null);
            try {
              const result = await previewRosterImport(form);
              setPreview(result);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Anteprima non disponibile.");
            }
          });
        }}
      >
        <label className={styles.label}>
          Competizione locale
          <select className={styles.select} name="competitionId" required>
            {competitions.map((cup) => (
              <option key={cup.id} value={cup.id}>
                {cup.name}
                {cup.editionId ? ` · ${cup.editionId}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.label}>
          Edition ID piattaforma-lcs
          <input className={styles.input} name="editionId" required />
        </label>
        <label className={styles.label}>
          <input type="checkbox" name="includeStaff" /> Includi staff (imported_staff)
        </label>
        <button className={styles.button} type="submit" disabled={pending}>
          Anteprima rosa
        </button>
      </form>

      {error ? <p className={styles.error}>{error}</p> : null}

      {preview ? (
        <div>
          {preview.groups.map((group) => {
            const mapping = mappings[group.externalTeamId ?? ""] ?? {
              localTeamId: group.localTeamId ?? "",
              create: false,
              schoolId: "",
            };
            return (
              <article key={group.externalTeamId ?? group.teamName} className={styles.card}>
                <h2>
                  {group.teamName} · {group.schoolName}
                </h2>
                <p className={styles.message}>
                  {group.localTeamName ? `Mappata a ${group.localTeamName}` : "Nessuna squadra locale"}
                </p>
                <label className={styles.label}>
                  Squadra locale
                  <select
                    className={styles.select}
                    value={mapping.localTeamId}
                    onChange={(event) =>
                      setMappings((current) => ({
                        ...current,
                        [group.externalTeamId ?? ""]: { ...mapping, localTeamId: event.target.value, create: false },
                      }))
                    }
                  >
                    <option value="">—</option>
                    {teams
                      .filter((team) => team.competitionId === preview.competitionId)
                      .map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className={styles.label}>
                  <input
                    type="checkbox"
                    checked={mapping.create}
                    onChange={(event) =>
                      setMappings((current) => ({
                        ...current,
                        [group.externalTeamId ?? ""]: { ...mapping, create: event.target.checked },
                      }))
                    }
                  />{" "}
                  Crea squadra locale con external_team_id
                </label>
                {mapping.create ? (
                  <label className={styles.label}>
                    Scuola
                    <select
                      className={styles.select}
                      value={mapping.schoolId}
                      onChange={(event) =>
                        setMappings((current) => ({
                          ...current,
                          [group.externalTeamId ?? ""]: { ...mapping, schoolId: event.target.value },
                        }))
                      }
                    >
                      <option value="">—</option>
                      {schools.map((school) => (
                        <option key={school.id} value={school.id}>
                          {school.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Giocatore</th>
                      <th>N°</th>
                      <th>Ruolo</th>
                      <th>Stato</th>
                      <th>Consensi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.members.map((member) => (
                      <tr key={member.registrationId}>
                        <td>{member.displayName}</td>
                        <td>{member.jerseyNumber ?? "—"}</td>
                        <td>
                          {member.staff ? "staff" : member.rosterRole ?? "giocatore"}
                        </td>
                        <td>
                          {member.eligible ? "eligibile" : "bloccato/sospeso"}
                          {member.localPlayerId ? " · match locale" : ""}
                        </td>
                        <td>
                          profilo {member.consents.publicProfileAllowed ? "sì" : "no"} · stats{" "}
                          {member.consents.statsAllowed ? "sì" : "no"} · foto{" "}
                          {member.consents.photoAllowed ? "sì" : "no"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </article>
            );
          })}
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData();
              form.set("competitionId", preview.competitionId);
              form.set("editionId", preview.editionId);
              form.set(
                "mappings",
                JSON.stringify(
                  preview.groups
                    .filter((group) => group.externalTeamId)
                    .map((group) => {
                      const mapping = mappings[group.externalTeamId ?? ""] ?? {
                        localTeamId: group.localTeamId ?? "",
                        create: false,
                        schoolId: "",
                      };
                      return {
                        externalTeamId: group.externalTeamId,
                        localTeamId: mapping.localTeamId || null,
                        create: mapping.create,
                        schoolId: mapping.schoolId || null,
                        teamName: group.teamName,
                      };
                    }),
                ),
              );
              start(async () => {
                setError(null);
                try {
                  await applyRosterImport(form);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Import fallito.");
                }
              });
            }}
          >
            <button className={styles.button} type="submit" disabled={pending}>
              Importa con visibility_hold e ack
            </button>
          </form>
        </div>
      ) : null}

      <h2 className={styles.title}>Riconcilia / rimuovi</h2>
      <form className={styles.form} action={reconcileRosterAction}>
        <label className={styles.label}>
          Competizione
          <select className={styles.select} name="competitionId" required>
            {competitions.map((cup) => (
              <option key={cup.id} value={cup.id}>
                {cup.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.label}>
          Squadra (opzionale)
          <select className={styles.select} name="teamId">
            <option value="">Tutta la coppa</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        </label>
        <button className={styles.button} type="submit">
          Riconcilia con piattaforma-lcs
        </button>
      </form>
      <form className={styles.form} action={unackImportedPlayerAction}>
        <label className={styles.label}>
          Giocatore importato da rimuovere
          <select className={styles.select} name="playerId" required>
            {importedPlayers.map((player) => (
              <option key={player.id} value={player.id}>
                {player.name} ({player.registrationId})
              </option>
            ))}
          </select>
        </label>
        <button className={styles.danger} type="submit">
          Unack e cancella dati personali
        </button>
      </form>
    </div>
  );
}
