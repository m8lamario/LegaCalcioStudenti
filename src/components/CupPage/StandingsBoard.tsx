import Link from "next/link";
import type { CupGroupStandings, CupStandingRow } from "@/lib/cup-types";
import { Crest } from "./Crest";
import { FormStrip } from "./FormStrip";
import styles from "./CupSubpage.module.css";

function signed(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

function TeamName({
  row,
  slug,
  className,
}: {
  row: CupStandingRow;
  slug: string;
  className: string;
}) {
  if (!row.teamSlug) return <span className={className}>{row.teamName}</span>;
  return (
    <Link href={`/competizioni/${slug}/squadre/${row.teamSlug}`} className={className}>
      {row.teamName}
    </Link>
  );
}

function CompactRows({ rows, slug }: { rows: CupStandingRow[]; slug: string }) {
  return (
    <ol className={`${styles.rankList} ${styles.standingsCompact}`}>
      {rows.map((row) => (
        <li key={row.teamId} className={styles.rankRow}>
          <span className={styles.rankNumber}>{row.rank}</span>
          <Crest name={row.teamName} logo={row.teamLogo} />
          <span className={styles.rankMain}>
            <TeamName row={row} slug={slug} className={styles.rankName} />
            <span className={styles.rankSub}>
              {row.played} G · {row.won} V · {row.drawn} N · {row.lost} P · DR {signed(row.goalDiff)}
            </span>
            <FormStrip form={row.form} />
          </span>
          <span className={styles.rankValue} aria-label={`${row.points} punti`}>
            {row.points}
          </span>
        </li>
      ))}
    </ol>
  );
}

function WideTable({ rows, slug, caption }: { rows: CupStandingRow[]; slug: string; caption: string }) {
  return (
    <div className={`${styles.tableWrap} ${styles.standingsWide}`}>
      <table className={styles.table}>
        <caption className="lcs-visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={styles.colTeam}>
              Squadra
            </th>
            <th scope="col">
              <abbr title="Punti">Pt</abbr>
            </th>
            <th scope="col">
              <abbr title="Giocate">G</abbr>
            </th>
            <th scope="col">
              <abbr title="Vinte">V</abbr>
            </th>
            <th scope="col">
              <abbr title="Pareggiate">N</abbr>
            </th>
            <th scope="col">
              <abbr title="Perse">P</abbr>
            </th>
            <th scope="col">
              <abbr title="Gol fatti">GF</abbr>
            </th>
            <th scope="col">
              <abbr title="Gol subiti">GS</abbr>
            </th>
            <th scope="col">
              <abbr title="Differenza reti">DR</abbr>
            </th>
            <th scope="col">Forma</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.teamId}>
              <th scope="row" className={styles.colTeam}>
                <span className={styles.cellTeam}>
                  <span className={styles.cellRank}>{row.rank}</span>
                  <Crest name={row.teamName} logo={row.teamLogo} />
                  <TeamName row={row} slug={slug} className={styles.teamLink} />
                </span>
              </th>
              <td className={styles.cellPoints}>{row.points}</td>
              <td>{row.played}</td>
              <td>{row.won}</td>
              <td>{row.drawn}</td>
              <td>{row.lost}</td>
              <td>{row.goalsFor}</td>
              <td>{row.goalsAgainst}</td>
              <td>{signed(row.goalDiff)}</td>
              <td>
                <FormStrip form={row.form} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GroupStandings({
  group,
  slug,
  showTitle,
}: {
  group: CupGroupStandings;
  slug: string;
  showTitle: boolean;
}) {
  const headingId = `classifica-${group.groupSlug}`;
  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <header className={styles.panelHeader}>
        <div className={styles.panelTitleGroup}>
          <p className={styles.panelCategory}>{showTitle ? "Girone" : group.groupName}</p>
          <h2 id={headingId} className={styles.panelTitle}>
            {showTitle ? group.groupName : "Classifica"}
          </h2>
        </div>
        <p className={styles.panelMeta}>{group.rows.length} squadre</p>
      </header>
      <CompactRows rows={group.rows} slug={slug} />
      <WideTable rows={group.rows} slug={slug} caption={`Classifica ${group.groupName}`} />
    </section>
  );
}
