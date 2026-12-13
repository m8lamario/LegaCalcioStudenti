import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { CupAwaiting } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { Panel } from "@/components/CupPage/Panel";
import { WalletButton } from "@/components/CupPage/WalletButton";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { CUP_AWAITING } from "@/data/cupAwaiting";
import { longDayLabel } from "@/lib/calendar";
import type { CupPassOffer, CupTicketDay } from "@/lib/cup-types";
import { romeDayBounds } from "@/lib/live/rome-day";
import {
  breakEvenEntries,
  formatEuro,
  formatEuroAmount,
  holderPriceCents,
  offerState,
  TICKET_PHASE_LABELS,
} from "@/lib/pass/pricing";
import { activatePass, findPass } from "@/lib/pass/store";
import { getStripe, isOnlineSaleConfigured } from "@/lib/pass/stripe";
import { getCupPassPage, getPublishedCupSlugs } from "@/lib/queries/cup";
import { pageMetadata } from "@/lib/seo";
import { isUuid } from "@/lib/slug";
import { BuyForm } from "./BuyForm";

type Search = { esito?: string; session_id?: string; ref?: string };

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Search>;
}

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCupPassPage(slug);
  if (!data) return { title: "Abbonamenti — Lega Calcio Studenti" };
  return pageMetadata({
    title: `Abbonamenti ${data.competition.name} — Lega Calcio Studenti`,
    description: `Il pass gironi e il listino delle serate della ${data.competition.name}.`,
    path: `/competizioni/${slug}/abbonamenti`,
  });
}

function coverage(days: CupTicketDay[]) {
  if (days.length === 0) return null;
  const first = longDayLabel(days[0].day);
  if (days.length === 1) return { count: "nella serata dei gironi", when: first };
  const last = longDayLabel(days[days.length - 1].day);
  return { count: `nelle ${days.length} serate dei gironi`, when: `da ${first} a ${last}` };
}

function PassCard({
  offer,
  groupDays,
  children,
}: {
  offer: CupPassOffer;
  groupDays: CupTicketDay[];
  children: ReactNode;
}) {
  const breakEven = breakEvenEntries(
    groupDays.map((day) => day.priceCents),
    offer.priceCents,
  );
  const covered = coverage(groupDays);
  return (
    <Panel category="Pass gironi" className={styles.passCard}>
      <p className={styles.priceRow}>
        <span className={styles.price}>{formatEuroAmount(offer.priceCents)}</span>
        <span className={styles.priceUnit}>euro</span>
      </p>
      <ul className={styles.passFacts}>
        {covered ? (
          <li>
            Ingresso compreso <strong>{covered.count}</strong>, {covered.when}.
          </li>
        ) : (
          <li>Ingresso compreso in tutte le serate dei gironi.</li>
        )}
        {breakEven ? (
          <li>
            Conviene da <strong>{breakEven} ingressi</strong>.
          </li>
        ) : null}
        {offer.saleEndsOn ? <li>In vendita fino a {longDayLabel(offer.saleEndsOn)}.</li> : null}
      </ul>
      {children}
      {offer.capPriceCents != null ? (
        <p className={styles.note}>
          Dal play-off paghi {formatEuro(offer.capPriceCents)} anche quando in cassa costa di più.
        </p>
      ) : null}
    </Panel>
  );
}

function Listino({ days, capCents }: { days: CupTicketDay[]; capCents: number | null }) {
  return (
    <Panel accent="blue" category="Listino" title="Sera per sera" headingId="listino">
      <ol className={styles.listinoList}>
        {days.map((day) => {
          const holder = holderPriceCents(day.priceCents, capCents);
          return (
            <li key={day.id} className={styles.listinoRow}>
              <span className={styles.listinoWhen}>
                <span className={styles.listinoPhase}>
                  {day.label ?? TICKET_PHASE_LABELS[day.phase]}
                </span>
                <span className={styles.listinoDate}>{longDayLabel(day.day)}</span>
              </span>
              {day.phase === "gironi" ? (
                <span className={styles.listinoPrice}>
                  <span className={styles.listinoIncluded}>Nel pass</span>
                  <span className={styles.listinoSub}>in cassa {formatEuro(day.priceCents)}</span>
                </span>
              ) : (
                <span className={styles.listinoPrice}>
                  <span className={styles.listinoAmount}>{formatEuro(day.priceCents)}</span>
                  {holder < day.priceCents ? (
                    <span className={styles.listinoSub}>con il pass, {formatEuro(holder)}</span>
                  ) : null}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function Success({
  holderName,
  code,
  walletUrl,
}: {
  holderName: string;
  code: string;
  walletUrl: string | null;
}) {
  return (
    <Panel category="Fatto" className={styles.passCard}>
      <h2 className={styles.closedTitle}>Il pass è tuo</h2>
      <p className={styles.lead}>
        {holderName}, ti abbiamo mandato il pass in posta. Al cancello basta il QR.
      </p>
      <div className={styles.actions}>
        <Link className={styles.cta} href={`/pass/${code}`}>
          Stampa
        </Link>
        {walletUrl ? <WalletButton href={walletUrl} /> : null}
        <Link className={styles.ctaGhost} href="/area">
          Apri i tuoi pass
        </Link>
      </div>
    </Panel>
  );
}

type StripeReturn =
  | { kind: "paid"; holderName: string; code: string; walletUrl: string | null }
  | { kind: "processing" }
  | { kind: "none" };

/** Il ritorno da Checkout attiva il pass se il webhook non è ancora arrivato. */
async function readStripeReturn(sessionId: string): Promise<StripeReturn> {
  const stripe = getStripe();
  if (!stripe) return { kind: "none" };
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const passId = session.metadata?.passId;
    if (passId && session.payment_status === "paid") {
      const pass = await activatePass(passId, session.id);
      if (pass?.status === "active") {
        return { kind: "paid", holderName: pass.holderName, code: pass.code, walletUrl: pass.walletUrl };
      }
    }
    return session.status === "complete" ? { kind: "processing" } : { kind: "none" };
  } catch (error) {
    console.error("[pass] Ritorno da Stripe non leggibile", error);
    return { kind: "none" };
  }
}

async function Purchase({
  slug,
  offer,
  groupDays,
  searchParams,
}: {
  slug: string;
  offer: CupPassOffer;
  groupDays: CupTicketDay[];
  searchParams: Promise<Search>;
}) {
  const search = await searchParams;

  if (search.esito === "ok" && search.session_id) {
    const result = await readStripeReturn(search.session_id);
    if (result.kind === "paid") {
      return <Success holderName={result.holderName} code={result.code} walletUrl={result.walletUrl} />;
    }
    if (result.kind === "processing") {
      return (
        <PassCard offer={offer} groupDays={groupDays}>
          <p className={styles.formAlert} role="status">
            Il pagamento è in verifica. Il pass arriva in posta appena Stripe lo conferma.
          </p>
        </PassCard>
      );
    }
  }

  await connection();
  const state = offerState(offer, romeDayBounds().day);
  if (state !== "selling") {
    return (
      <PassCard offer={offer} groupDays={groupDays}>
        <div>
          <p className={styles.closedTitle}>Vendita chiusa</p>
          {offer.saleEndsOn ? (
            <p className={styles.note}>Si poteva prendere fino a {longDayLabel(offer.saleEndsOn)}.</p>
          ) : null}
        </div>
      </PassCard>
    );
  }

  if (!isOnlineSaleConfigured()) {
    return (
      <PassCard offer={offer} groupDays={groupDays}>
        <div>
          <p className={styles.closedTitle}>In cassa</p>
          <p className={styles.note}>Il pass si prende alla cassa del campo, in una delle serate dei gironi.</p>
        </div>
      </PassCard>
    );
  }

  let defaults: { holderName: string; email: string } | undefined;
  const cancelled = search.esito === "annullato";
  if (cancelled && search.ref && isUuid(search.ref)) {
    const pending = await findPass(search.ref);
    if (pending?.status === "pending") {
      defaults = { holderName: pending.holderName, email: pending.email };
    }
  }

  return (
    <PassCard offer={offer} groupDays={groupDays}>
      <BuyForm slug={slug} cancelled={cancelled} defaults={defaults} />
    </PassCard>
  );
}

export default async function CupPassPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const data = await getCupPassPage(slug);
  if (!data) notFound();
  const { competition, offer, days } = data;
  const groupDays = days.filter((day) => day.phase === "gironi");
  const lead = offer?.capPriceCents != null
    ? `Copre le sere dei gironi. Dal play-off, in cassa, paghi al massimo ${formatEuro(offer.capPriceCents)}.`
    : "Copre le sere dei gironi. Dal play-off l'ingresso si paga in cassa.";

  return (
    <CupSubpage
      competition={competition}
      title="Il"
      script="pass"
      lead={offer ? lead : undefined}
      current="abbonamenti"
    >
      {!offer && days.length === 0 ? (
        <CupAwaiting copy={CUP_AWAITING.pass} />
      ) : (
        <div className={styles.passLayout}>
          {offer ? (
            <Suspense
              fallback={
                <PassCard offer={offer} groupDays={groupDays}>
                  <p className={styles.waiting}>Un momento…</p>
                </PassCard>
              }
            >
              <Purchase slug={slug} offer={offer} groupDays={groupDays} searchParams={searchParams} />
            </Suspense>
          ) : null}
          {days.length > 0 ? <Listino days={days} capCents={offer?.capPriceCents ?? null} /> : null}
        </div>
      )}
    </CupSubpage>
  );
}
