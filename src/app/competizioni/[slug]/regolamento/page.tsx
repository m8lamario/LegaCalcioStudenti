import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BodyBlocks } from "@/components/CupPage/BodyBlocks";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { Panel } from "@/components/CupPage/Panel";
import styles from "@/components/CupPage/CupSubpage.module.css";
import type { CupPhaseInfo } from "@/lib/cup-types";
import { getCupRegulations, getPublishedCupSlugs } from "@/lib/queries/cup";
import { pageMetadata } from "@/lib/seo";
import { pointsSentence, tieBreakerList, tieBreakSentence } from "@/lib/standings-copy";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCupRegulations(slug);
  if (!data) return { title: "Regolamento — Lega Calcio Studenti" };
  return pageMetadata({
    title: `Regolamento ${data.competition.name} — Lega Calcio Studenti`,
    description: `Tempi, punti, spareggi e fasi della ${data.competition.name}.`,
    path: `/competizioni/${slug}/regolamento`,
  });
}

function formatDay(value: string | null) {
  if (!value) return null;
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("it-IT", { day: "numeric", month: "long" });
}

function phaseDates(phase: CupPhaseInfo) {
  const start = formatDay(phase.startsOn);
  const end = formatDay(phase.endsOn);
  if (start && end && start !== end) return `${start} — ${end}`;
  return start ?? end;
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export default async function CupRegulationsPage({ params }: Props) {
  const { slug } = await params;
  const data = await getCupRegulations(slug);
  if (!data) notFound();

  const pdf = data.competition.regulationsUrl;
  const tieBreakers = tieBreakerList(data.rules);
  const tieBreak = tieBreakSentence(data.rules);
  const timeNotes = [
    data.extraTime ? `Supplementari 2 × ${data.extraHalfMinutes}′ dove previsti.` : null,
    data.penalties ? "Rigori nelle sfide a eliminazione che li prevedono." : null,
  ].filter(Boolean);

  const docPanel = pdf ? (
    <Panel category="Documento" title="Il testo ufficiale" className={styles.regDoc} headingId="documento">
      <div className={styles.panelStack}>
        <p className={styles.note}>
          Il regolamento completo, con le norme disciplinari, da scaricare e conservare.
        </p>
        <a className={styles.ctaGhost} href={pdf} target="_blank" rel="noopener noreferrer">
          Scarica il PDF
        </a>
      </div>
    </Panel>
  ) : null;

  return (
    <CupSubpage
      competition={data.competition}
      title="Il"
      script="regolamento"
      lead="Quanto dura una partita, quanto vale un risultato e come si passa il turno."
      current="regolamento"
    >
      <ul className={styles.factGrid} aria-label="Regole in breve">
        <li className={styles.factCard}>
          <p className={styles.factLabel}>Tempi</p>
          <p className={styles.factValue}>2 × {data.halfMinutes}′</p>
          {timeNotes.map((note) => (
            <p key={note} className={styles.factNote}>
              {note}
            </p>
          ))}
        </li>
        <li className={styles.factCard}>
          <p className={styles.factLabel}>Punti</p>
          <p className={styles.factValue}>
            {data.rules.winPoints} · {data.rules.drawPoints} · {data.rules.lossPoints}
          </p>
          <p className={styles.factNote}>{pointsSentence(data.rules)}</p>
        </li>
        {tieBreak ? (
          <li className={styles.factCard}>
            <p className={styles.factLabel}>Spareggi</p>
            <p className={styles.factValue}>{capitalize(tieBreakers[0])}</p>
            <p className={styles.factNote}>{tieBreak}</p>
          </li>
        ) : null}
        {data.phases.length > 0 ? (
          <li className={styles.factCard}>
            <p className={styles.factLabel}>Fasi</p>
            <ol className={styles.factPhases}>
              {data.phases.map((phase) => {
                const dates = phaseDates(phase);
                return (
                  <li key={phase.name}>
                    <p className={styles.factPhaseName}>{phase.name}</p>
                    {dates ? <p className={styles.factNote}>{dates}</p> : null}
                  </li>
                );
              })}
            </ol>
          </li>
        ) : null}
      </ul>

      {data.body.length > 0 ? (
        <div className={styles.regLayout}>
          {docPanel}
          <article className={styles.prose} aria-label="Testo del regolamento">
            <BodyBlocks blocks={data.body} />
          </article>
        </div>
      ) : (
        docPanel
      )}
    </CupSubpage>
  );
}
