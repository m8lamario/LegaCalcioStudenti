export type FormResult = "W" | "D" | "L";

export type FormMatch = {
  status: string;
  kickoffAt: string | null;
  roundNumber: number | null;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeScore: number | null;
  awayScore: number | null;
};

function playedAt(match: FormMatch) {
  return match.kickoffAt ? Date.parse(match.kickoffAt) : 0;
}

/** Ultime `limit` partite finite della squadra, dalla più vecchia alla più recente. */
export function teamForm(teamId: string, matches: FormMatch[], limit = 5): FormResult[] {
  const finished = matches
    .filter(
      (match) =>
        match.status === "finished" &&
        match.homeScore != null &&
        match.awayScore != null &&
        (match.homeTeamId === teamId || match.awayTeamId === teamId),
    )
    .sort(
      (a, b) =>
        playedAt(a) - playedAt(b) || (a.roundNumber ?? 0) - (b.roundNumber ?? 0),
    );

  return finished.slice(-limit).map((match) => {
    const scored = match.homeTeamId === teamId ? match.homeScore! : match.awayScore!;
    const conceded = match.homeTeamId === teamId ? match.awayScore! : match.homeScore!;
    if (scored > conceded) return "W";
    if (scored === conceded) return "D";
    return "L";
  });
}
