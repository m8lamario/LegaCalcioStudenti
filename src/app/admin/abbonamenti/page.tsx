import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { competitions, passOffers, passes, ticketDays } from "@/db/schema";
import { deleteTicketDay, resendPass, savePassOffer, saveTicketDay } from "@/lib/admin/pass-actions";
import { requireUser } from "@/lib/auth/guards";
import { canManageContent } from "@/lib/auth/session";
import { longDayLabel } from "@/lib/calendar";
import { formatPassCode } from "@/lib/pass/code";
import {
  breakEvenEntries,
  formatEuro,
  TICKET_PHASE_LABELS,
  TICKET_PHASES,
} from "@/lib/pass/pricing";
import { isOnlineSaleConfigured } from "@/lib/pass/stripe";
import { AdminRoute } from "../AdminRoute";
import styles from "../admin.module.css";
import pass from "./abbonamenti.module.css";
import { IssueForm } from "./IssueForm";
import { RevokeButton } from "./RevokeButton";

const STATUS_LABELS = {
  pending: "In attesa di pagamento",
  active: "Attivo",
  revoked: "Revocato",
  refunded: "Rimborsato",
} as const;

const ORIGIN_LABELS = { online: "Online", staff: "Cassa" } as const;

function centsToInput(cents: number | null | undefined) {
  if (cents == null) return "";
  return (cents / 100).toFixed(2).replace(".", ",").replace(",00", "");
}

export default function AdminPassesPage({
  searchParams,
}: {
  searchParams: Promise<{ coppa?: string }>;
}) {
  return (
    <AdminRoute>
      <Content searchParams={searchParams} />
    </AdminRoute>
  );
}

async function Content({ searchParams }: { searchParams: Promise<{ coppa?: string }> }) {
  const user = await requireUser();
  const { coppa } = await searchParams;
  const db = getDb();
  const cups = (await db.select().from(competitions).orderBy(asc(competitions.sortOrder))).filter(
    (cup) => canManageContent(user, cup.cityId),
  );
  const selected = cups.find((cup) => cup.id === coppa) ?? (cups.length === 1 ? cups[0] : null);

  return (
    <section className={pass.page}>
      <h1 className={styles.title}>Abbonamenti</h1>
      <p className={styles.message}>
        Listino delle serate, pass gironi, emissione in cassa.{" "}
        <Link href="/admin/abbonamenti/verifica">Apri la verifica al cancello</Link>.
      </p>

      <form className={styles.compactForm} method="get">
        <label className={styles.label}>
          Coppa
          <select className={styles.select} name="coppa" defaultValue={selected?.id ?? ""}>
            <option value="" disabled>
              Scegli una coppa
            </option>
            {cups.map((cup) => (
              <option key={cup.id} value={cup.id}>
                {cup.name}
              </option>
            ))}
          </select>
        </label>
        <button className={styles.button} type="submit">
          Apri
        </button>
      </form>

      {selected ? <CupPasses competition={selected} /> : null}
    </section>
  );
}

async function CupPasses({ competition }: { competition: typeof competitions.$inferSelect }) {
  const db = getDb();
  const [days, [offer], rows] = await Promise.all([
    db
      .select()
      .from(ticketDays)
      .where(eq(ticketDays.competitionId, competition.id))
      .orderBy(asc(ticketDays.day)),
    db.select().from(passOffers).where(eq(passOffers.competitionId, competition.id)).limit(1),
    db
      .select()
      .from(passes)
      .where(eq(passes.competitionId, competition.id))
      .orderBy(desc(passes.createdAt))
      .limit(300),
  ]);
  const groupPrices = days.filter((day) => day.phase === "gironi").map((day) => day.priceCents);
  const breakEven = offer ? breakEvenEntries(groupPrices, offer.priceCents) : null;
  const activeCount = rows.filter((row) => row.status === "active").length;

  return (
    <>
      <section className={pass.block} aria-labelledby="giornate">
        <h2 id="giornate" className={pass.heading}>
          Giornate a listino
        </h2>
        <p className={styles.message}>
          Una riga per sera. Le serate «Gironi» sono comprese nel pass; dalle altre fasi il titolare
          paga il listino o il tetto, se più basso.
        </p>
        {days.length > 0 ? (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Data</th>
                <th>Fase</th>
                <th>Etichetta</th>
                <th>In cassa</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.id}>
                  <td>{longDayLabel(day.day)}</td>
                  <td>{TICKET_PHASE_LABELS[day.phase]}</td>
                  <td>{day.label ?? "—"}</td>
                  <td>{formatEuro(day.priceCents)}</td>
                  <td>
                    <form action={deleteTicketDay}>
                      <input type="hidden" name="competitionId" value={competition.id} />
                      <input type="hidden" name="id" value={day.id} />
                      <button className={styles.danger} type="submit">
                        Togli
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className={styles.message}>Nessuna serata a listino.</p>
        )}
        <form className={styles.compactForm} action={saveTicketDay}>
          <input type="hidden" name="competitionId" value={competition.id} />
          <label className={styles.label}>
            Data
            <input className={styles.input} type="date" name="day" required />
          </label>
          <label className={styles.label}>
            Fase
            <select className={styles.select} name="phase" defaultValue="gironi">
              {TICKET_PHASES.map((phase) => (
                <option key={phase} value={phase}>
                  {TICKET_PHASE_LABELS[phase]}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.label}>
            Etichetta
            <input className={styles.input} name="label" placeholder="Quarti di finale" />
          </label>
          <label className={styles.label}>
            Prezzo in cassa (€)
            <input className={styles.input} name="price" inputMode="decimal" placeholder="2" required />
          </label>
          <button className={styles.button} type="submit">
            Aggiungi o aggiorna
          </button>
        </form>
      </section>

      <section className={pass.block} aria-labelledby="offerta">
        <h2 id="offerta" className={pass.heading}>
          Pass gironi
        </h2>
        <form className={styles.form} action={savePassOffer}>
          <input type="hidden" name="competitionId" value={competition.id} />
          <label className={pass.check}>
            <input type="checkbox" name="active" defaultChecked={offer?.active ?? false} /> In vendita
          </label>
          <label className={styles.label}>
            Prezzo del pass (€)
            <input
              className={styles.input}
              name="price"
              inputMode="decimal"
              defaultValue={centsToInput(offer?.priceCents)}
              required
            />
          </label>
          <label className={styles.label}>
            Fine vendita (vuoto: fino a quando la spegni)
            <input
              className={styles.input}
              type="date"
              name="saleEndsOn"
              defaultValue={offer?.saleEndsOn ?? ""}
            />
          </label>
          <label className={styles.label}>
            Tetto per il titolare dal play-off (€, vuoto: paga il listino)
            <input
              className={styles.input}
              name="cap"
              inputMode="decimal"
              defaultValue={centsToInput(offer?.capPriceCents)}
            />
          </label>
          <p className={pass.readout} aria-live="polite">
            {!offer
              ? "Salva il prezzo per vedere da quante serate conviene."
              : breakEven
                ? `In pagina: «Conviene da ${breakEven} ingressi» su ${groupPrices.length} serate di gironi.`
                : groupPrices.length === 0
                  ? "Aggiungi le serate dei gironi per calcolare la convenienza."
                  : "Con questi prezzi il pass costa più di tutte le serate dei gironi: la frase sulla convenienza non compare."}
          </p>
          {!isOnlineSaleConfigured() ? (
            <p className={styles.message}>
              Pagamento online spento (manca STRIPE_SECRET_KEY): in pagina il pass si prende solo in cassa.
            </p>
          ) : null}
          <button className={styles.button} type="submit">
            Salva il pass
          </button>
        </form>
      </section>

      <section className={pass.block} aria-labelledby="cassa">
        <h2 id="cassa" className={pass.heading}>
          Emissione in cassa
        </h2>
        <p className={styles.message}>
          Il pass nasce attivo e parte la stessa email dell&apos;acquisto online.
        </p>
        <IssueForm competitionId={competition.id} />
      </section>

      <section className={pass.block} aria-labelledby="emessi">
        <h2 id="emessi" className={pass.heading}>
          Pass emessi · {activeCount} attivi
        </h2>
        {rows.length === 0 ? (
          <p className={styles.message}>Nessun pass per questa coppa.</p>
        ) : (
          <div className={pass.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Titolare</th>
                  <th>Codice</th>
                  <th>Stato</th>
                  <th>Origine</th>
                  <th>Azioni</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.holderName}</strong>
                      <br />
                      <span className={pass.muted}>{row.email}</span>
                    </td>
                    <td className={pass.code}>{formatPassCode(row.code)}</td>
                    <td>{STATUS_LABELS[row.status]}</td>
                    <td>{ORIGIN_LABELS[row.origin]}</td>
                    <td>
                      <div className={pass.rowActions}>
                        {row.status === "active" ? (
                          <>
                            <Link href={`/pass/${row.code}`} target="_blank">
                              Stampa
                            </Link>
                            <form action={resendPass}>
                              <input type="hidden" name="passId" value={row.id} />
                              <button className={styles.logout} type="submit">
                                Reinvia email
                              </button>
                            </form>
                          </>
                        ) : null}
                        {row.status === "active" || row.status === "pending" ? (
                          <RevokeButton passId={row.id} holderName={row.holderName} />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
