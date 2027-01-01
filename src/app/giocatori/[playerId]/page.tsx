import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb } from "@/db";
import { competitions, players, schools, teams } from "@/db/schema";
import { playerTag } from "@/lib/cache-tags";
import { isPublicPlayerProfilesUnblocked } from "@/lib/integrations/flags";
import { loadPreferencesByExternalUserIds, prefsForExternalUser } from "@/lib/player-preferences";
import { publicPlayerDto, resolvePublicPlayerView } from "@/lib/player-visibility";
import { pageMetadata } from "@/lib/seo";
import styles from "@/components/CupPage/CupPage.module.css";

interface Props {
  params: Promise<{ playerId: string }>;
}

export async function generateStaticParams() {
  const rows = await getDb()
    .select({ playerId: players.id })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(eq(competitions.status, "published"))
    .limit(200);
  if (rows.length > 0) return rows;
  return [{ playerId: "00000000-0000-4000-8000-000000000000" }];
}

async function loadPublicPlayer(playerId: string) {
  "use cache";
  cacheLife("max");
  cacheTag(playerTag(playerId));
  if (!isPublicPlayerProfilesUnblocked()) return null;
  const [row] = await getDb()
    .select({
      player: players,
      team: teams,
      school: schools,
      competition: competitions,
    })
    .from(players)
    .innerJoin(teams, eq(players.teamId, teams.id))
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .leftJoin(schools, eq(teams.schoolId, schools.id))
    .where(eq(players.id, playerId))
    .limit(1);
  if (!row || row.competition.status !== "published") return null;
  const prefsMap = await loadPreferencesByExternalUserIds(
    row.player.externalUserId ? [row.player.externalUserId] : [],
  );
  const view = resolvePublicPlayerView(
    row.player,
    prefsForExternalUser(prefsMap, row.player.externalUserId),
  );
  if (!view.profileAllowed || !view.visibleInRoster) return null;
  return {
    view: publicPlayerDto(view),
    teamName: row.team.name,
    schoolName: row.school?.name ?? null,
    competitionName: row.competition.name,
    competitionSlug: row.competition.slug,
    position: row.player.position,
    number: row.player.number,
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { playerId } = await params;
  const data = await loadPublicPlayer(playerId);
  if (!data) {
    return { title: "Giocatore — Lega Calcio Studenti", robots: { index: false, follow: false } };
  }
  return pageMetadata({
    title: `${data.view.displayLabel} — ${data.competitionName}`,
    description: `Profilo di ${data.view.displayLabel} in ${data.competitionName}.`,
    path: `/giocatori/${playerId}`,
    image: data.view.photoUrl ?? undefined,
  });
}

export default async function PublicPlayerPage({ params }: Props) {
  const { playerId } = await params;
  const data = await loadPublicPlayer(playerId);
  if (!data) notFound();
  return (
    <section className={`lcs-container ${styles.subpage}`}>
      <p className={styles.eyebrow}>{data.competitionName}</p>
      <h1 className={styles.sectionTitle}>{data.view.displayLabel}</h1>
      {data.view.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={data.view.photoUrl} alt="" width={160} height={160} />
      ) : null}
      <p>
        {data.teamName}
        {data.schoolName ? ` · ${data.schoolName}` : ""}
        {data.number != null ? ` · #${data.number}` : ""}
        {data.position ? ` · ${data.position}` : ""}
      </p>
      {data.view.fullName ? <p>{data.view.fullName}</p> : null}
    </section>
  );
}
