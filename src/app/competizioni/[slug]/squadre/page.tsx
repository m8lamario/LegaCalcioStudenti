import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CupAwaiting } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { TeamCard } from "@/components/CupPage/TeamCard";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { CUP_AWAITING } from "@/data/cupAwaiting";
import type { CupTeamListItem } from "@/lib/cup-types";
import { getCupTeams, getPublishedCupSlugs } from "@/lib/queries/cup";
import { pageMetadata } from "@/lib/seo";

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCupTeams(slug);
  if (!data) return { title: "Squadre — Lega Calcio Studenti" };
  return pageMetadata({
    title: `Squadre ${data.competition.name} — Lega Calcio Studenti`,
    description: `Le squadre della ${data.competition.name}.`,
    path: `/competizioni/${slug}/squadre`,
  });
}

function chapters(teams: CupTeamListItem[]) {
  const map = new Map<string, { key: string; name: string | null; teams: CupTeamListItem[] }>();
  for (const team of teams) {
    const key = team.groupId ?? "senza-girone";
    const chapter = map.get(key) ?? { key, name: team.groupName, teams: [] };
    chapter.teams.push(team);
    map.set(key, chapter);
  }
  return [...map.values()];
}

export default async function CupTeamsPage({ params }: Props) {
  const { slug } = await params;
  const data = await getCupTeams(slug);
  if (!data) notFound();
  const list = chapters(data.teams);
  const named = list.some((chapter) => chapter.name);

  return (
    <CupSubpage
      competition={data.competition}
      title="Le"
      script="squadre"
      lead="Gli istituti in campo, girone per girone, con la prossima sfida di ognuno."
      current="squadre"
    >
      {data.teams.length === 0 ? (
        <CupAwaiting copy={CUP_AWAITING.teams} />
      ) : (
        list.map((chapter) => {
          const headingId = `girone-${chapter.key}`;
          return (
            <section
              key={chapter.key}
              className={styles.chapter}
              aria-labelledby={named ? headingId : undefined}
              aria-label={named ? undefined : "Squadre"}
            >
              {named ? (
                <header className={styles.chapterHead}>
                  <span className={styles.sidelineTick} aria-hidden="true" />
                  <h2 id={headingId} className={styles.chapterTitle}>
                    {chapter.name ?? "Senza girone"}
                  </h2>
                  <p className={styles.chapterMeta}>
                    {chapter.teams.length === 1 ? "1 squadra" : `${chapter.teams.length} squadre`}
                  </p>
                </header>
              ) : null}
              <ul className={styles.teamGrid}>
                {chapter.teams.map((team) => (
                  <li key={team.id}>
                    <TeamCard team={team} slug={slug} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </CupSubpage>
  );
}
