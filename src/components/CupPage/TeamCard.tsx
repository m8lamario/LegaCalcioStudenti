import Link from "next/link";
import type { CupTeamListItem } from "@/lib/cup-types";
import { Crest } from "./Crest";
import { MatchScore } from "./MatchRow";
import styles from "./CupSubpage.module.css";

function opponentOf(team: CupTeamListItem, match: NonNullable<CupTeamListItem["nextMatch"]>) {
  const opponent = match.homeTeam?.id === team.id ? match.awayTeam : match.homeTeam;
  return opponent?.name ?? "Da definire";
}

export function TeamCard({ team, slug }: { team: CupTeamListItem; slug: string }) {
  const match = team.nextMatch ?? team.lastMatch;
  const matchLabel = team.nextMatch
    ? team.nextMatch.status === "live"
      ? "In campo ora"
      : "Prossima"
    : "Ultimo risultato";
  return (
    <Link href={`/competizioni/${slug}/squadre/${team.slug}`} className={styles.teamCard}>
      <span className={styles.teamCardHead}>
        <Crest name={team.name} logo={team.logo} size="medium" />
        <span className={styles.teamCardText}>
          <span className={styles.teamCardName}>{team.name}</span>
          {team.schoolName && team.schoolName !== team.name ? (
            <span className={styles.teamCardSchool}>{team.schoolName}</span>
          ) : null}
        </span>
      </span>
      {team.standing ? (
        <span className={styles.teamCardStanding}>
          <span>{team.standing.rank}ª in classifica</span>
          <span className={styles.factStrong}>{team.standing.points} pt</span>
        </span>
      ) : null}
      {match ? (
        <span className={styles.miniMatch}>
          <span className={styles.miniMatchText}>
            <span className={styles.miniMatchLabel}>{matchLabel}</span>
            <span className={styles.miniMatchOpponent}>contro {opponentOf(team, match)}</span>
          </span>
          <MatchScore match={match} withDay />
        </span>
      ) : null}
    </Link>
  );
}
