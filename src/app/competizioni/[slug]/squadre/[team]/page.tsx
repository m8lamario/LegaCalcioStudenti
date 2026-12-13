import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CupAwaiting } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { Crest } from "@/components/CupPage/Crest";
import { FormStrip } from "@/components/CupPage/FormStrip";
import { MatchRow } from "@/components/CupPage/MatchRow";
import { Panel } from "@/components/CupPage/Panel";
import { JsonLd } from "@/components/JsonLd/JsonLd";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { CUP_AWAITING } from "@/data/cupAwaiting";
import { sportsTeamJsonLd } from "@/lib/jsonLd";
import { getCupTeamPage, getPublishedTeamParams } from "@/lib/queries/cup";
import { withSharedRank } from "@/lib/rank";
import { groupRoster } from "@/lib/roster";
import { pageMetadata } from "@/lib/seo";

interface Props {
  params: Promise<{ slug: string; team: string }>;
}

export async function generateStaticParams() {
  return getPublishedTeamParams();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, team } = await params;
  const data = await getCupTeamPage(slug, team);
  if (!data) return { title: "Squadra — Lega Calcio Studenti" };
  return pageMetadata({
    title: `${data.team.name} — ${data.competition.name}`,
    description: `Rosa, risultati e statistiche di ${data.team.name} nella ${data.competition.name}.`,
    path: `/competizioni/${slug}/squadre/${team}`,
    image: data.team.logo ?? data.competition.logo ?? undefined,
  });
}

export default async function CupTeamPage({ params }: Props) {
  const { slug, team } = await params;
  const data = await getCupTeamPage(slug, team);
  if (!data) notFound();

  const roster = groupRoster(data.players);
  const featured = data.nextMatch ?? data.matches[0] ?? null;
  const results = data.nextMatch ? data.matches : data.matches.slice(1);
  const facts = [
    data.team.schoolName && data.team.schoolName !== data.team.name ? data.team.schoolName : null,
    data.team.groupName,
  ].filter((fact): fact is string => Boolean(fact));

  return (
    <>
      <JsonLd
        data={sportsTeamJsonLd({
          name: data.team.name,
          slug: data.team.slug,
          competitionSlug: data.competition.slug,
          competitionName: data.competition.name,
          logo: data.team.logo,
        })}
      />
      <CupSubpage
        competition={data.competition}
        title={data.team.name}
        current="squadre"
        brand={<Crest name={data.team.name} logo={data.team.logo} size="large" />}
        facts={
          facts.length > 0 || data.standing ? (
            <div className={styles.factLine}>
              {facts.map((fact) => (
                <span key={fact}>{fact}</span>
              ))}
              {data.standing ? (
                <span>
                  {data.standing.rank}ª · <span className={styles.factStrong}>{data.standing.points} pt</span>
                </span>
              ) : null}
              {data.standing ? <FormStrip form={data.standing.form} /> : null}
            </div>
          ) : null
        }
      >
        <Panel
          accent="blue"
          category={data.nextMatch ? "Calendario" : featured ? "Campo" : "Calendario"}
          title={data.nextMatch ? "Prossima partita" : featured ? "Ultimo risultato" : "Prossima partita"}
          headingId="prossima"
          meta={
            <Link
              href={`/competizioni/${slug}/partite?squadra=${data.team.slug}`}
              className={styles.textLink}
            >
              Tutto il calendario
            </Link>
          }
        >
          {featured ? (
            <MatchRow match={featured} large withDay />
          ) : (
            <CupAwaiting copy={CUP_AWAITING.teamResults} />
          )}
        </Panel>

        <Panel category="Squadra" title="Rosa" headingId="rosa">
          {roster.length === 0 ? (
            <CupAwaiting copy={CUP_AWAITING.roster} />
          ) : (
            <div className={styles.rosterGroups}>
              {roster.map((group) => (
                <section key={group.key} aria-label={group.label}>
                  <h3 className={styles.rosterRole}>{group.label}</h3>
                  <ul className={styles.rosterList}>
                    {group.players.map((player) => (
                      <li key={player.id} className={styles.rosterItem}>
                        <span className={styles.rosterNumber}>{player.number ?? ""}</span>
                        <span className={styles.rosterName}>{player.name}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Panel>

        {results.length > 0 ? (
          <Panel accent="blue" category="Campo" title="Risultati" headingId="risultati">
            <ul className={styles.matchList}>
              {results.map((match) => (
                <li key={match.id}>
                  <MatchRow match={match} withDay />
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}

        {data.scorers.length > 0 ? (
          <Panel category="Gol" title="Marcatori" headingId="marcatori">
            <ol className={styles.rankList}>
              {withSharedRank(data.scorers, (row) => row.goals).map(({ row, rank }) => (
                <li key={row.playerId} className={`${styles.rankRow} ${styles.rankRowPlain}`}>
                  <span className={styles.rankNumber}>{rank}</span>
                  <span className={styles.rankName}>{row.name}</span>
                  <span className={styles.rankValue} aria-label={`${row.goals} gol`}>
                    {row.goals}
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        ) : null}
      </CupSubpage>
    </>
  );
}
