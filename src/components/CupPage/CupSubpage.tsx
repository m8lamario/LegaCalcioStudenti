import Link from "next/link";
import type { ReactNode } from "react";
import type { CupCompetition } from "@/lib/cup-types";
import type { CupTabKey } from "@/lib/cup-nav";
import { withKeptLines } from "@/lib/typography";
import { CupSubnav } from "./CupSubnav";
import styles from "./CupSubpage.module.css";

export function CupSubpage({
  competition,
  title,
  script,
  lead,
  brand,
  facts,
  current,
  children,
}: {
  competition: CupCompetition;
  /** Parte del titolo in display maiuscolo. */
  title: string;
  /** Una sola parola in Machton acqua, dopo il titolo. */
  script?: string;
  lead?: string;
  /** Stemma accanto al titolo (pagina squadra). */
  brand?: ReactNode;
  /** Riga di fatti sotto il titolo. */
  facts?: ReactNode;
  current?: CupTabKey;
  children: ReactNode;
}) {
  const heading = (
    <h1 className={styles.title}>
      {script ? (
        <>
          <span>{title} </span>
          <span className={styles.titleScript}>{script}</span>
        </>
      ) : (
        title
      )}
    </h1>
  );

  return (
    <section className={`lcs-container ${styles.page}`}>
      <header className={styles.intro}>
        <div className={styles.eyebrowRow}>
          <span className={styles.sidelineTick} aria-hidden="true" />
          <p className={styles.eyebrow}>{competition.name}</p>
        </div>
        {brand ? (
          <div className={styles.introBrand}>
            {brand}
            {heading}
          </div>
        ) : (
          heading
        )}
        {facts}
        {lead ? <p className={styles.lead}>{withKeptLines(lead)}</p> : null}
      </header>
      <CupSubnav slug={competition.slug} current={current} showPass={competition.passPage} />
      <div className={styles.body}>{children}</div>
      <Link href={`/competizioni/${competition.slug}`} className={styles.backLink}>
        <span aria-hidden="true">←</span>
        <span>Torna a {competition.name}</span>
      </Link>
    </section>
  );
}
