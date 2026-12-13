import Link from "next/link";
import { romeTime, shortDayLabel, romeDateKey } from "@/lib/calendar";
import type { CupMatchView } from "@/lib/cup-types";
import styles from "./CupSubpage.module.css";

const STATUS: Record<CupMatchView["status"], { label: string; className: string }> = {
  live: { label: "Live", className: styles.statusLive },
  finished: { label: "Finale", className: styles.statusFinal },
  scheduled: { label: "In programma", className: styles.statusMuted },
  postponed: { label: "Rinviata", className: styles.statusMuted },
};

function hasScore(match: CupMatchView) {
  return match.homeScore != null && match.awayScore != null && match.status !== "scheduled";
}

export function MatchScore({ match, withDay = false }: { match: CupMatchView; withDay?: boolean }) {
  if (hasScore(match)) {
    return (
      <span className={styles.scoreBox} aria-label={`${match.homeScore} a ${match.awayScore}`}>
        <span>{match.homeScore}</span>
        <span className={styles.scoreSep} aria-hidden="true">
          –
        </span>
        <span>{match.awayScore}</span>
      </span>
    );
  }
  const label = match.kickoffAt
    ? withDay
      ? `${shortDayLabel(romeDateKey(match.kickoffAt))} · ${romeTime(match.kickoffAt)}`
      : romeTime(match.kickoffAt)
    : match.dateLabel ?? "Da definire";
  return <span className={styles.timeBox}>{label}</span>;
}

export function MatchRow({
  match,
  large = false,
  withDay = false,
}: {
  match: CupMatchView;
  large?: boolean;
  /** Nel calendario la data sta nell'intestazione della sera; altrove va nella scatola. */
  withDay?: boolean;
}) {
  const status = STATUS[match.status];
  const meta = [match.roundLabel, match.groupName].filter(Boolean).join(" · ") || "Partita";
  return (
    <Link
      href={`/partite/${match.id}`}
      className={`${styles.matchRow} ${large ? styles.matchRowLarge : ""}`}
    >
      <span className={styles.matchMeta}>
        <span className={styles.matchRound}>{meta}</span>
        {match.venueName ? <span className={styles.matchVenue}>{match.venueName}</span> : null}
      </span>
      <span className={styles.matchCenter}>
        <span className={styles.teamHome}>{match.homeTeam?.name ?? "Da definire"}</span>
        <MatchScore match={match} withDay={withDay} />
        <span className={styles.teamAway}>{match.awayTeam?.name ?? "Da definire"}</span>
      </span>
      <span className={styles.matchStatus}>
        <span className={status.className}>{status.label}</span>
      </span>
    </Link>
  );
}
