import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WalletButton } from "@/components/CupPage/WalletButton";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { formatEuro } from "@/lib/pass/pricing";
import { getAreaEmail } from "@/lib/pass/holder";
import { activePassesForEmail } from "@/lib/pass/store";
import { AreaLinkForm } from "./AreaLinkForm";

export const metadata: Metadata = {
  title: "I tuoi pass — Lega Calcio Studenti",
  robots: { index: false, follow: false },
};

type Search = { link?: string };

export default function AreaPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <section className={`lcs-container ${styles.page}`}>
      <header className={styles.intro}>
        <div className={styles.eyebrowRow}>
          <span className={styles.sidelineTick} aria-hidden="true" />
          <p className={styles.eyebrow}>Lega Calcio Studenti</p>
        </div>
        <h1 className={styles.title}>
          <span>I tuoi </span>
          <span className={styles.titleScript}>pass</span>
        </h1>
      </header>
      <Suspense fallback={<p className={styles.waiting}>Un momento…</p>}>
        <AreaContent searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function AreaContent({ searchParams }: { searchParams: Promise<Search> }) {
  const [{ link }, email] = await Promise.all([searchParams, getAreaEmail()]);

  if (!email) {
    return (
      <div className={styles.passLayout}>
        <div className={styles.panel}>
          <p className={styles.lead}>
            Scrivi l&apos;email usata per il pass: ti arriva un link per vederli tutti, con QR, stampa
            e Google Wallet.
          </p>
          <AreaLinkForm notice={link === "scaduto" ? "Questo link non è più valido." : null} />
        </div>
      </div>
    );
  }

  const rows = await activePassesForEmail(email);

  return (
    <div className={styles.body}>
      <div className={styles.factLine}>
        <span className={styles.factPlain}>{email}</span>
        <form action="/area/esci" method="post">
          <button className={styles.textLink} type="submit">
            Esci
          </button>
        </form>
      </div>
      {rows.length === 0 ? (
        <div className={styles.passLayout}>
          <div className={styles.panel}>
            <p className={styles.closedTitle}>Nessun pass su questo indirizzo</p>
            <p className={styles.note}>
              Se il pass è a un&apos;altra email, chiedi il link per quella.
            </p>
            <AreaLinkForm />
          </div>
        </div>
      ) : (
        <ul className={styles.passGrid}>
          {rows.map(({ pass, competition, offer }) => (
            <li key={pass.id} className={styles.passItem}>
              <p className={styles.eyebrow}>{competition.name}</p>
              <p className={styles.passHolder}>{pass.holderName}</p>
              <p className={styles.note}>
                Gironi inclusi.
                {offer?.capPriceCents != null
                  ? ` Dal play-off paghi al massimo ${formatEuro(offer.capPriceCents)}.`
                  : " Dal play-off si paga in cassa."}
              </p>
              <div className={styles.actions}>
                <Link className={styles.ctaGhost} href={`/pass/${pass.code}`}>
                  Stampa
                </Link>
                {pass.walletUrl ? <WalletButton href={pass.walletUrl} /> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
