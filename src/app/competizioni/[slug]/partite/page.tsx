import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CupAwaiting } from "@/components/CupPage/CupAwaiting";
import { CupSubpage } from "@/components/CupPage/CupSubpage";
import { MatchRow } from "@/components/CupPage/MatchRow";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { CUP_AWAITING } from "@/data/cupAwaiting";
import { groupByDay, longDayLabel, shortDayLabel, type CalendarDay } from "@/lib/calendar";
import type { CupMatchView } from "@/lib/cup-types";
import { getCupMatches, getPublishedCupSlugs } from "@/lib/queries/cup";
import { pageMetadata } from "@/lib/seo";

interface Props {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ girone?: string; squadra?: string }>;
}

export async function generateStaticParams() {
  return getPublishedCupSlugs();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const data = await getCupMatches(slug);
  if (!data) return { title: "Partite — Lega Calcio Studenti" };
  return pageMetadata({
    title: `Partite ${data.competition.name} — Lega Calcio Studenti`,
    description: `Calendario e risultati della ${data.competition.name}.`,
    path: `/competizioni/${slug}/partite`,
  });
}

export default async function CupMatchesPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const data = await getCupMatches(slug);
  if (!data) notFound();

  return (
    <CupSubpage
      competition={data.competition}
      title="Il"
      script="calendario"
      lead="Sera per sera: orari, campi e risultati di ogni partita."
      current="partite"
    >
      <Suspense fallback={<p className={styles.waiting}>Il calendario sta arrivando…</p>}>
        <MatchesList slug={slug} searchParams={searchParams} />
      </Suspense>
    </CupSubpage>
  );
}

type PhaseBlock = {
  key: string;
  name: string | null;
  days: CalendarDay<CupMatchView>[];
};

function phaseBlocks(days: CalendarDay<CupMatchView>[]) {
  const blocks: PhaseBlock[] = [];
  for (const day of days) {
    const current = blocks.at(-1);
    if (!current || day.startsPhase) {
      blocks.push({ key: `${day.phaseId ?? "fase"}-${day.key}`, name: day.phaseName, days: [day] });
    } else {
      current.days.push(day);
    }
  }
  return blocks;
}

function dayMeta(day: CalendarDay<CupMatchView>) {
  const count = day.matches.length === 1 ? "1 partita" : `${day.matches.length} partite`;
  const hours =
    day.firstTime && day.lastTime
      ? day.firstTime === day.lastTime
        ? day.firstTime
        : `${day.firstTime}–${day.lastTime}`
      : null;
  return [count, hours].filter(Boolean).join(" · ");
}

async function MatchesList({
  slug,
  searchParams,
}: {
  slug: string;
  searchParams: Promise<{ girone?: string; squadra?: string }>;
}) {
  const data = await getCupMatches(slug);
  if (!data) return null;
  const { girone, squadra } = await searchParams;
  const filtered = data.matches.filter((match) => {
    if (girone && match.groupSlug !== girone) return false;
    if (
      squadra &&
      match.homeTeam?.slug !== squadra &&
      match.awayTeam?.slug !== squadra
    ) {
      return false;
    }
    return true;
  });

  if (data.matches.length === 0) {
    return <CupAwaiting copy={CUP_AWAITING.matches} />;
  }

  const blocks = phaseBlocks(groupByDay(filtered));

  return (
    <>
      {data.groups.length > 0 || data.teams.length > 0 ? (
        <form className={styles.filters} method="get" aria-label="Filtra il calendario">
          {data.groups.length > 0 ? (
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Girone</span>
              <select className={styles.select} name="girone" defaultValue={girone ?? ""}>
                <option value="">Tutti i gironi</option>
                {data.groups.map((group) => (
                  <option key={group.slug} value={group.slug}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {data.teams.length > 0 ? (
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Squadra</span>
              <select className={styles.select} name="squadra" defaultValue={squadra ?? ""}>
                <option value="">Tutte le squadre</option>
                {data.teams.map((team) => (
                  <option key={team.slug} value={team.slug}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <button className={styles.ctaGhost} type="submit">
            Filtra
          </button>
        </form>
      ) : null}
      {filtered.length === 0 ? (
        <CupAwaiting copy={CUP_AWAITING.matchesFilter} />
      ) : (
        blocks.map((block) => (
          <section
            key={block.key}
            className={styles.phaseBlock}
            aria-label={block.name ?? "Calendario"}
          >
            {block.name ? (
              <div className={styles.eyebrowRow}>
                <p className={styles.eyebrow}>{block.name}</p>
              </div>
            ) : null}
            {block.days.map((day) => (
              <section
                key={day.key}
                className={styles.dayGroup}
                aria-label={day.dateKey ? longDayLabel(day.dateKey) : (day.roundLabels[0] ?? "Data da definire")}
              >
                <header className={styles.dayHead}>
                  <h2 className={styles.dayTitle}>
                    {day.dateKey
                      ? shortDayLabel(day.dateKey)
                      : (day.roundLabels[0] ?? "Data da definire")}
                  </h2>
                  <p className={styles.dayMeta}>{dayMeta(day)}</p>
                </header>
                <ul className={styles.matchList}>
                  {day.matches.map((match) => (
                    <li key={match.id}>
                      <MatchRow match={match} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </section>
        ))
      )}
    </>
  );
}
