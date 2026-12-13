import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CupAwaiting, hasStandingsResults } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { MatchRow } from "@/components/CupPage/MatchRow";
import { Panel } from "@/components/CupPage/Panel";
import { GroupStandings } from "@/components/CupPage/StandingsBoard";
import { TabbedPanels } from "@/components/CupPage/TabbedPanels";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { CUP_AWAITING } from "@/data/cupAwaiting";
import { getCupStandingsPage, getPublishedCupSlugs } from "@/lib/queries/cup";
import { pageMetadata } from "@/lib/seo";
import { tieBreakSentence } from "@/lib/standings-copy";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCupStandingsPage(slug);
  if (!data) return { title: "Classifica — Lega Calcio Studenti" };
  return pageMetadata({
    title: `Classifica ${data.competition.name} — Lega Calcio Studenti`,
    description: `Classifica dei gironi della ${data.competition.name}.`,
    path: `/competizioni/${slug}/classifica`,
  });
}

export default async function CupStandingsPage({ params }: Props) {
  const { slug } = await params;
  const data = await getCupStandingsPage(slug);
  if (!data) notFound();
  const live = hasStandingsResults(data.standings);
  const tieBreak = tieBreakSentence(data.rules);
  const several = data.standings.length > 1;

  return (
    <CupSubpage
      competition={data.competition}
      title="La"
      script="classifica"
      lead="Punti, differenza reti e forma delle ultime cinque, girone per girone."
      current="classifica"
    >
      {live ? (
        <div className={styles.panelStack}>
          {several ? (
            <TabbedPanels
              label="Gironi"
              panels={data.standings.map((group) => ({
                id: group.groupSlug,
                label: group.groupName,
                content: <GroupStandings group={group} slug={slug} showTitle />,
              }))}
            />
          ) : (
            <GroupStandings group={data.standings[0]} slug={slug} showTitle={false} />
          )}
          {tieBreak ? <p className={styles.note}>{tieBreak}</p> : null}
        </div>
      ) : (
        <CupAwaiting copy={CUP_AWAITING.standings} />
      )}
      {data.knockout.length > 0 ? (
        <Panel accent="blue" category="Tabellone" title="Eliminazione diretta" headingId="tabellone">
          <div className={styles.panelStack}>
            {data.knockout.map((round) => (
              <section key={round.label} className={styles.dayGroup} aria-label={round.label}>
                <header className={styles.dayHead}>
                  <h3 className={styles.dayTitle}>{round.label}</h3>
                  <p className={styles.dayMeta}>
                    {round.matches.length === 1 ? "1 partita" : `${round.matches.length} partite`}
                  </p>
                </header>
                <ul className={styles.matchList}>
                  {round.matches.map((match) => (
                    <li key={match.id}>
                      <MatchRow match={match} withDay />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Panel>
      ) : null}
    </CupSubpage>
  );
}
