import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { WalletButton } from "@/components/CupPage/WalletButton";
import { getDb } from "@/db";
import { passOffers } from "@/db/schema";
import { formatPassCode, isPassCodeShape, normalizePassCode } from "@/lib/pass/code";
import { formatEuro } from "@/lib/pass/pricing";
import { findPassByCode } from "@/lib/pass/store";
import styles from "./pass.module.css";
import { PrintButton } from "./PrintButton";

export const metadata: Metadata = {
  title: "Il tuo pass — Lega Calcio Studenti",
  robots: { index: false, follow: false },
};

export default function PassSheetPage({ params }: { params: Promise<{ codice: string }> }) {
  return (
    <Suspense
      fallback={
        <section className={`lcs-container ${styles.page}`}>
          <p className={styles.note}>Un momento…</p>
        </section>
      }
    >
      <PassSheet params={params} />
    </Suspense>
  );
}

async function PassSheet({ params }: { params: Promise<{ codice: string }> }) {
  const { codice } = await params;
  const code = normalizePassCode(decodeURIComponent(codice));
  const found = isPassCodeShape(code) ? await findPassByCode(code) : null;

  if (!found || found.pass.status !== "active") {
    return (
      <section className={`lcs-container ${styles.page}`}>
        <div className={styles.sheet}>
          <p className={styles.eyebrow}>Pass</p>
          <h1 className={styles.holder}>Questo pass non è attivo</h1>
          <p className={styles.note}>
            Il codice non esiste, il pagamento non si è concluso oppure il pass è stato revocato. Se
            pensi sia un errore, scrivi alla coppa dai contatti in pagina Info.
          </p>
          <Link className={styles.ghost} href="/area">
            I tuoi pass
          </Link>
        </div>
      </section>
    );
  }

  const { pass, competition } = found;
  const [offer] = await getDb()
    .select({ capPriceCents: passOffers.capPriceCents })
    .from(passOffers)
    .where(eq(passOffers.competitionId, competition.id))
    .limit(1);
  const qr = await QRCode.toString(pass.code, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#000000", light: "#ffffff" },
  });
  const cap = offer?.capPriceCents ?? null;

  return (
    <section className={`lcs-container ${styles.page}`}>
      <article className={styles.sheet} aria-labelledby="pass-holder">
        <header className={styles.head}>
          {competition.logo ? (
            <Image src={competition.logo} alt="" width={56} height={56} className={styles.logo} />
          ) : null}
          <div>
            <p className={styles.eyebrow}>{competition.name}</p>
            <p className={styles.kind}>Pass gironi</p>
          </div>
        </header>
        <h1 id="pass-holder" className={styles.holder}>
          {pass.holderName}
        </h1>
        <p className={styles.note}>
          Ingresso compreso in tutte le serate dei gironi.
          {cap != null
            ? ` Dal play-off paghi al massimo ${formatEuro(cap)} a serata.`
            : " Dal play-off l'ingresso si paga in cassa."}
        </p>
        <div className={styles.qr} role="img" aria-label={`QR del pass ${formatPassCode(pass.code)}`}>
          <div dangerouslySetInnerHTML={{ __html: qr }} />
        </div>
        <p className={styles.code}>{formatPassCode(pass.code)}</p>
        <p className={styles.printOnly}>Mostra questo foglio al cancello. Il pass è personale.</p>
        <div className={styles.actions}>
          <PrintButton className={styles.ghost} />
          {pass.walletUrl ? <WalletButton href={pass.walletUrl} /> : null}
          <Link className={styles.textLink} href="/area">
            I tuoi pass
          </Link>
        </div>
      </article>
    </section>
  );
}
