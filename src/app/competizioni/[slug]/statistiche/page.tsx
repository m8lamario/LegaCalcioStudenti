import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CupAwaiting, hasFinishedTeamStats } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { Panel } from "@/components/CupPage/Panel";
import { TabbedPanels } from "@/components/CupPage/TabbedPanels";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { CUP_AWAITING } from "@/data/cupAwaiting";
import { getCupStats, getPublishedCupSlugs } from "@/lib/queries/cup";
import { withSharedRank } from "@/lib/rank";
import { pageMetadata } from "@/lib/seo";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCupStats(slug);
  if (!data) return { title: "Statistiche — Lega Calcio Studenti" };
  return pageMetadata({
    title: `Statistiche ${data.competition.name} — Lega Calcio Studenti`,
    description: `Marcatori, cartellini e numeri della ${data.competition.name}.`,
    path: `/competizioni/${slug}/statistiche`,
  });
}

function cardsLabel(yellow: number, red: number) {
  const parts = [];
  if (yellow > 0) parts.push(yellow === 1 ? "1 giallo" : `${yellow} gialli`);
  if (red > 0) parts.push(red === 1 ? "1 rosso" : `${red} rossi`);
  return parts.join(" · ");
}

export default async function CupStatsPage({ params }: Props) {
  const { slug } = await params;
  const data = await getCupStats(slug);
  if (!data) notFound();
  const seasonLive = hasFinishedTeamStats(data.attack);
  const hasNumbers = data.scorers.length > 0 || data.cards.length > 0 || seasonLive;
  const page = {
    competition: data.competition,
    title: "I",
    script: "numeri",
    lead: "Chi segna, chi si fa ammonire, quali istituti pesano davanti e dietro.",
    current: "statistiche" as const,
  };

  if (!hasNumbers) {
    return (
      <CupSubpage {...page}>
        <CupAwaiting copy={CUP_AWAITING.stats} />
      </CupSubpage>
    );
  }

  const scorers = (
    <Panel category="Gol" title="Marcatori" headingId="marcatori">
      {data.scorers.length > 0 ? (
        <ol className={styles.rankList}>
          {withSharedRank(data.scorers, (row) => row.goals).map(({ row, rank }) => (
            <li key={row.playerId} className={`${styles.rankRow} ${styles.rankRowPlain}`}>
              <span className={styles.rankNumber}>{rank}</span>
              <span className={styles.rankMain}>
                <span className={styles.rankName}>{row.name}</span>
                {row.teamName ? <span className={styles.rankSub}>{row.teamName}</span> : null}
              </span>
              <span className={styles.rankValue} aria-label={`${row.goals} gol`}>
                {row.goals}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <CupAwaiting copy={CUP_AWAITING.scorers} />
      )}
    </Panel>
  );

  const cards = (
    <Panel category="Disciplina" title="Cartellini" headingId="cartellini">
      {data.cards.length > 0 ? (
        <ol className={styles.rankList}>
          {withSharedRank(data.cards, (row) => `${row.red}:${row.yellow}`).map(({ row, rank }) => (
            <li key={row.playerId} className={`${styles.rankRow} ${styles.rankRowPlain}`}>
              <span className={styles.rankNumber}>{rank}</span>
              <span className={styles.rankMain}>
                <span className={styles.rankName}>{row.name}</span>
                {row.teamName ? <span className={styles.rankSub}>{row.teamName}</span> : null}
              </span>
              <span className={styles.rankValueText}>{cardsLabel(row.yellow, row.red)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <CupAwaiting copy={CUP_AWAITING.cards} />
      )}
    </Panel>
  );

  const teams = (
    <Panel category="Istituti" title="Squadre" headingId="squadre-numeri">
      {seasonLive ? (
        <div className={styles.subListGrid}>
          <div>
            <h3 className={styles.subListTitle}>Miglior attacco</h3>
            <ol className={styles.rankList}>
              {withSharedRank(data.attack.slice(0, 8), (row) => row.goalsFor).map(({ row, rank }) => (
                <li key={row.teamId} className={`${styles.rankRow} ${styles.rankRowPlain}`}>
                  <span className={styles.rankNumber}>{rank}</span>
                  <span className={styles.rankName}>{row.teamName}</span>
                  <span className={styles.rankValue} aria-label={`${row.goalsFor} gol fatti`}>
                    {row.goalsFor}
                  </span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h3 className={styles.subListTitle}>Miglior difesa</h3>
            {data.defense.length > 0 ? (
              <ol className={styles.rankList}>
                {withSharedRank(data.defense.slice(0, 8), (row) => row.goalsAgainst).map(
                  ({ row, rank }) => (
                    <li key={row.teamId} className={`${styles.rankRow} ${styles.rankRowPlain}`}>
                      <span className={styles.rankNumber}>{rank}</span>
                      <span className={styles.rankName}>{row.teamName}</span>
                      <span className={styles.rankValue} aria-label={`${row.goalsAgainst} gol subiti`}>
                        {row.goalsAgainst}
                      </span>
                    </li>
                  ),
                )}
              </ol>
            ) : (
              <CupAwaiting copy={CUP_AWAITING.defense} />
            )}
          </div>
        </div>
      ) : (
        <CupAwaiting copy={CUP_AWAITING.attack} />
      )}
    </Panel>
  );

  return (
    <CupSubpage {...page}>
      <TabbedPanels
        label="Tabelloni"
        desktopAll
        panels={[
          { id: "marcatori", label: "Marcatori", content: scorers },
          { id: "cartellini", label: "Cartellini", content: cards },
          { id: "squadre", label: "Squadre", content: teams },
        ]}
      />
    </CupSubpage>
  );
}
