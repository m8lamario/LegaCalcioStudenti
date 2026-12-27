import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import {
  competitions,
  matchdayWindows,
  matchdays,
  matches,
  phases,
  venues,
} from "@/db/schema";
import {
  assignMatchToMatchday,
  cancelMatchdayWindow,
  deleteMatchday,
  saveMatchday,
  saveMatchdayWindow,
} from "@/lib/admin/matchday-actions";
import { matchdayErrorFromQuery } from "@/lib/admin/matchday-errors";
import { requireUser } from "@/lib/auth/guards";
import { canAssignMatchToMatchday, canManageMatchdays } from "@/lib/auth/access";
import { civilDateInputValue, toDatetimeLocalRome } from "@/lib/matchdays/iso";
import { accessPolicyToJson } from "@/lib/matchdays/policy";
import { windowAssignmentLabel, windowsForAssignment } from "@/lib/matchdays/window-options";
import { AdminRoute } from "../AdminRoute";
import styles from "../admin.module.css";

export default function AdminMatchdaysPage({
  searchParams,
}: {
  searchParams: Promise<{ errore?: string | string[] }>;
}) {
  return (
    <AdminRoute>
      <Content searchParams={searchParams} />
    </AdminRoute>
  );
}

async function Content({
  searchParams,
}: {
  searchParams: Promise<{ errore?: string | string[] }>;
}) {
  const user = await requireUser();
  const { errore } = await searchParams;
  const actionError = matchdayErrorFromQuery(errore);
  const db = getDb();
  const [cups, phaseRows, dayRows, windowRows, venueRows, matchRows] = await Promise.all([
    db.select().from(competitions),
    db.select().from(phases),
    db.select().from(matchdays).orderBy(desc(matchdays.number)),
    db.select().from(matchdayWindows),
    db.select().from(venues),
    db.select().from(matches),
  ]);
  const visibleCups = cups.filter((cup) => canAssignMatchToMatchday(user, cup.cityId));
  const visibleIds = new Set(visibleCups.map((cup) => cup.id));
  const visibleDays = dayRows.filter((day) => visibleIds.has(day.competitionId));
  const unassigned = matchRows.filter(
    (match) => visibleIds.has(match.competitionId) && !match.matchdayId,
  );
  const canEdit = (cityId: string | null) => canManageMatchdays(user, cityId);
  const cupName = new Map(cups.map((cup) => [cup.id, cup.name]));
  const phaseName = new Map(phaseRows.map((phase) => [phase.id, phase.name]));
  const venueName = new Map(venueRows.map((venue) => [venue.id, venue.name]));

  return (
    <section>
      <h1 className={styles.title}>Giornate</h1>
      {actionError ? (
        <p className={styles.error} role="alert">
          {actionError}
        </p>
      ) : null}
      <p className={styles.message}>
        Numero libero, indipendente dalle date. Nello stesso giorno possono convivere giornate diverse.
        Access policy derivata dalla fase. Senza editionId o finestre la giornata non parte verso lcs-pass.
      </p>

      {unassigned.length > 0 ? (
        <article className={styles.card}>
          <h2>Da assegnare</h2>
          <p className={styles.message}>
            Partite senza giornata (fase mancante, numero assente o collisione nel backfill).
          </p>
          {unassigned.map((match) => (
            <form key={match.id} className={styles.compactForm} action={assignMatchToMatchday}>
              <input type="hidden" name="matchId" value={match.id} />
              <span>
                {match.roundLabel ?? "Senza turno"} · {match.id.slice(0, 8)}
              </span>
              <select className={styles.select} name="matchdayId" required>
                <option value="">Giornata</option>
                {visibleDays
                  .filter((day) => day.competitionId === match.competitionId)
                  .map((day) => (
                    <option key={day.id} value={day.id}>
                      {day.label} (#{day.number})
                    </option>
                  ))}
              </select>
              <select className={styles.select} name="windowId">
                <option value="">Finestra</option>
                {windowsForAssignment({
                  windows: windowRows,
                  matchdays: visibleDays,
                  competitionId: match.competitionId,
                }).map((window) => {
                  const day = visibleDays.find((item) => item.id === window.matchdayId);
                  return (
                    <option key={window.id} value={window.id}>
                      {windowAssignmentLabel({
                        matchdayLabel: day?.label,
                        matchdayNumber: day?.number,
                        venueName: venueName.get(window.venueId),
                        date: window.date,
                      })}
                    </option>
                  );
                })}
              </select>
              <button className={styles.button} type="submit">
                Assegna
              </button>
            </form>
          ))}
        </article>
      ) : null}

      {visibleDays.map((day) => {
        const cup = cups.find((item) => item.id === day.competitionId);
        const windows = windowRows.filter((window) => window.matchdayId === day.id);
        return (
          <article key={day.id} className={styles.card}>
            <p>
              <strong>{day.label}</strong> · #{day.number} · {cupName.get(day.competitionId)} ·{" "}
              {phaseName.get(day.phaseId)} · {day.status} · {accessPolicyToJson(day.accessPolicy)} · v
              {day.sourceVersion}
            </p>
            {windows.map((window) => (
              <div key={window.id}>
                <p>
                  {venueName.get(window.venueId)} · {civilDateInputValue(window.date)} · {window.status} ·{" "}
                  {toDatetimeLocalRome(window.gateOpensAt)}–{toDatetimeLocalRome(window.gateClosesAt)} Europe/Rome
                </p>
                {canEdit(cup?.cityId ?? null) ? (
                  <>
                    <form className={styles.compactForm} action={saveMatchdayWindow}>
                      <input type="hidden" name="id" value={window.id} />
                      <input type="hidden" name="matchdayId" value={day.id} />
                      <select
                        className={styles.select}
                        name="venueId"
                        defaultValue={window.venueId}
                        required
                        title="Impianto"
                      >
                        {venueRows.map((venue) => (
                          <option key={venue.id} value={venue.id}>
                            {venue.name}
                          </option>
                        ))}
                      </select>
                      <input
                        className={styles.input}
                        type="date"
                        name="date"
                        defaultValue={civilDateInputValue(window.date)}
                        required
                        title="Data civile Europe/Rome"
                      />
                      <input
                        className={styles.input}
                        type="datetime-local"
                        name="gateOpensAt"
                        defaultValue={toDatetimeLocalRome(window.gateOpensAt)}
                        required
                        title="Apertura varchi (Europe/Rome)"
                      />
                      <input
                        className={styles.input}
                        type="datetime-local"
                        name="gateClosesAt"
                        defaultValue={toDatetimeLocalRome(window.gateClosesAt)}
                        required
                        title="Chiusura varchi (Europe/Rome)"
                      />
                      <input
                        className={styles.input}
                        type="datetime-local"
                        name="staffCheckInFrom"
                        defaultValue={toDatetimeLocalRome(window.staffCheckInFrom)}
                        required
                        title="Inizio fascia staff (Europe/Rome)"
                      />
                      <input
                        className={styles.input}
                        type="datetime-local"
                        name="staffCheckInUntil"
                        defaultValue={toDatetimeLocalRome(window.staffCheckInUntil)}
                        required
                        title="Fine fascia staff (Europe/Rome)"
                      />
                      <select className={styles.select} name="status" defaultValue={window.status} title="Stato">
                        <option value="draft">draft</option>
                        <option value="scheduled">scheduled</option>
                        <option value="open">open</option>
                        <option value="closed">closed</option>
                        <option value="cancelled">cancelled</option>
                      </select>
                      <button className={styles.button} type="submit">
                        Salva finestra
                      </button>
                    </form>
                    <form action={cancelMatchdayWindow}>
                      <input type="hidden" name="id" value={window.id} />
                      <button className={styles.danger} type="submit">
                        Annulla finestra
                      </button>
                    </form>
                  </>
                ) : null}
              </div>
            ))}
            {canEdit(cup?.cityId ?? null) ? (
              <>
                <p className={styles.message}>Nuova finestra. Orari in ora civile Europe/Rome.</p>
                <form className={styles.compactForm} action={saveMatchdayWindow}>
                  <input type="hidden" name="matchdayId" value={day.id} />
                  <select className={styles.select} name="venueId" required title="Impianto">
                    {venueRows.map((venue) => (
                      <option key={venue.id} value={venue.id}>
                        {venue.name}
                      </option>
                    ))}
                  </select>
                  <input className={styles.input} type="date" name="date" required title="Data civile Europe/Rome" />
                  <input
                    className={styles.input}
                    type="datetime-local"
                    name="gateOpensAt"
                    required
                    title="Apertura varchi (Europe/Rome)"
                  />
                  <input
                    className={styles.input}
                    type="datetime-local"
                    name="gateClosesAt"
                    required
                    title="Chiusura varchi (Europe/Rome)"
                  />
                  <input
                    className={styles.input}
                    type="datetime-local"
                    name="staffCheckInFrom"
                    required
                    title="Inizio fascia staff (Europe/Rome)"
                  />
                  <input
                    className={styles.input}
                    type="datetime-local"
                    name="staffCheckInUntil"
                    required
                    title="Fine fascia staff (Europe/Rome)"
                  />
                  <select className={styles.select} name="status" defaultValue="scheduled" title="Stato">
                    <option value="draft">draft</option>
                    <option value="scheduled">scheduled</option>
                    <option value="open">open</option>
                    <option value="closed">closed</option>
                    <option value="cancelled">cancelled</option>
                  </select>
                  <button className={styles.button} type="submit">
                    Aggiungi finestra
                  </button>
                </form>
                <form className={styles.compactForm} action={saveMatchday}>
                  <input type="hidden" name="id" value={day.id} />
                  <input type="hidden" name="competitionId" value={day.competitionId} />
                  <input type="hidden" name="phaseId" value={day.phaseId} />
                  <input type="hidden" name="number" value={day.number} />
                  <input type="hidden" name="label" value={day.label} />
                  <select className={styles.select} name="status" defaultValue={day.status}>
                    <option value="draft">draft</option>
                    <option value="scheduled">scheduled</option>
                    <option value="active">active</option>
                    <option value="closed">closed</option>
                    <option value="cancelled">cancelled</option>
                  </select>
                  <button className={styles.button} type="submit">
                    Aggiorna stato
                  </button>
                </form>
                <form className={styles.compactForm} action={deleteMatchday}>
                  <input type="hidden" name="id" value={day.id} />
                  <input className={styles.input} name="confirm" placeholder="ELIMINA" />
                  <button className={styles.danger} type="submit">
                    Elimina giornata
                  </button>
                </form>
              </>
            ) : null}
          </article>
        );
      })}

      {user.role !== "refertista" ? (
        <>
          <h2 className={styles.title}>Nuova giornata</h2>
          <p className={styles.message}>
            Ogni form è di una sola coppa: la fase elenca solo le fasi di quella coppa.
          </p>
          {cups
            .filter((cup) => canEdit(cup.cityId))
            .map((cup) => {
              const cupPhases = phaseRows.filter((phase) => phase.competitionId === cup.id);
              return (
                <article key={cup.id} className={styles.card}>
                  <h3>{cup.name}</h3>
                  {cupPhases.length === 0 ? (
                    <p className={styles.message}>Nessuna fase: creala in Fasi prima di aggiungere una giornata.</p>
                  ) : (
                    <form className={styles.form} action={saveMatchday}>
                      <input type="hidden" name="competitionId" value={cup.id} />
                      <label className={styles.label}>
                        Fase
                        <select className={styles.select} name="phaseId" required>
                          {cupPhases.map((phase) => (
                            <option key={phase.id} value={phase.id}>
                              {phase.name} ({phase.kind})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={styles.label}>
                        Numero (libero)
                        <input className={styles.input} name="number" required />
                      </label>
                      <label className={styles.label}>
                        Label
                        <input className={styles.input} name="label" required />
                      </label>
                      <label className={styles.label}>
                        Stato
                        <select className={styles.select} name="status" defaultValue="draft">
                          <option value="draft">draft</option>
                          <option value="scheduled">scheduled</option>
                          <option value="active">active</option>
                          <option value="closed">closed</option>
                        </select>
                      </label>
                      <button className={styles.button} type="submit">
                        Salva giornata
                      </button>
                    </form>
                  )}
                </article>
              );
            })}
        </>
      ) : null}
    </section>
  );
}
