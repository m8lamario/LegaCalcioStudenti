import type { StandingsRules, StandingsTieBreaker } from "@/db/schema";

const TIE_BREAKER_LABELS: Record<Exclude<StandingsTieBreaker, "points">, string> = {
  head_to_head: "scontro diretto",
  goal_difference: "differenza reti",
  goals_for: "gol fatti",
  name: "ordine alfabetico",
};

export function tieBreakerList(rules: StandingsRules) {
  return rules.tieBreakers
    .filter((key): key is Exclude<StandingsTieBreaker, "points"> => key !== "points")
    .map((key) => TIE_BREAKER_LABELS[key]);
}

/** «A parità di punti: scontro diretto, differenza reti, gol fatti.» */
export function tieBreakSentence(rules: StandingsRules) {
  const list = tieBreakerList(rules);
  if (list.length === 0) return null;
  return `A parità di punti: ${list.join(", ")}.`;
}

function pointsWord(value: number) {
  return value === 1 ? "punto" : "punti";
}

/** «3 punti la vittoria, 1 il pareggio, 0 la sconfitta.» */
export function pointsSentence(rules: StandingsRules) {
  return `${rules.winPoints} ${pointsWord(rules.winPoints)} la vittoria, ${rules.drawPoints} il pareggio, ${rules.lossPoints} la sconfitta.`;
}
