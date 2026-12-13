import { describe, expect, it } from "vitest";
import { bodyToText, parseBodyText } from "./body-text";
import { groupByDay, shortDayLabel } from "./calendar";
import { withSharedRank } from "./rank";
import { groupRoster } from "./roster";
import { DEFAULT_STANDINGS_RULES } from "./standings";
import { pointsSentence, tieBreakSentence } from "./standings-copy";
import { teamForm } from "./team-form";

describe("standings copy", () => {
  it("reads the tie breakers in plain Italian", () => {
    expect(tieBreakSentence(DEFAULT_STANDINGS_RULES)).toBe(
      "A parità di punti: scontro diretto, differenza reti, gol fatti, ordine alfabetico.",
    );
    expect(pointsSentence(DEFAULT_STANDINGS_RULES)).toBe(
      "3 punti la vittoria, 1 il pareggio, 0 la sconfitta.",
    );
    expect(tieBreakSentence({ ...DEFAULT_STANDINGS_RULES, tieBreakers: ["points"] })).toBeNull();
  });
});

describe("groupRoster", () => {
  it("orders roles and keeps unknown roles after the known ones", () => {
    const groups = groupRoster([
      { id: "1", name: "Rossi", number: 9, position: "Attaccante" },
      { id: "2", name: "Bianchi", number: 1, position: "Portiere" },
      { id: "3", name: "Verdi", number: 4, position: "Difensore centrale" },
      { id: "4", name: "Neri", number: 8, position: "Centrocampista" },
      { id: "5", name: "Gialli", number: null, position: "Jolly" },
      { id: "6", name: "Blu", number: null, position: null },
      { id: "7", name: "Viola", number: 2, position: "Difensore" },
    ]);
    expect(groups.map((group) => group.label)).toEqual([
      "Portieri",
      "Difesa",
      "Centrocampo",
      "Attacco",
      "Jolly",
      "Altri",
    ]);
    expect(groups[1].players.map((player) => player.number)).toEqual([2, 4]);
  });

  it("calls a list without roles simply Rosa", () => {
    const groups = groupRoster([{ id: "1", name: "Rossi", number: 9, position: null }]);
    expect(groups).toEqual([
      { key: "rosa", label: "Rosa", players: [{ id: "1", name: "Rossi", number: 9, position: null }] },
    ]);
  });
});

describe("regulation text", () => {
  it("round-trips headings, paragraphs and lists", () => {
    const text = "## Tempi\n\nDue tempi da 25 minuti.\nSenza intervallo lungo.\n\n- Rigori\n- Supplementari\n\n### Note\nNiente.";
    const blocks = parseBodyText(text);
    expect(blocks).toEqual([
      { type: "h2", text: "Tempi" },
      { type: "p", text: "Due tempi da 25 minuti. Senza intervallo lungo." },
      { type: "ul", items: ["Rigori", "Supplementari"] },
      { type: "h3", text: "Note" },
      { type: "p", text: "Niente." },
    ]);
    expect(parseBodyText(bodyToText(blocks))).toEqual(blocks);
  });
});

describe("teamForm", () => {
  it("returns the last five finished results, oldest first", () => {
    const base = { status: "finished", roundNumber: null, homeTeamId: "a", awayTeamId: "b" };
    const matches = [
      { ...base, kickoffAt: "2027-04-04T15:00:00Z", homeScore: 2, awayScore: 0 },
      { ...base, kickoffAt: "2027-04-11T15:00:00Z", homeScore: 1, awayScore: 1 },
      { ...base, kickoffAt: "2027-04-18T15:00:00Z", homeScore: 0, awayScore: 3 },
      { ...base, kickoffAt: "2027-04-25T15:00:00Z", homeScore: null, awayScore: null, status: "scheduled" },
    ];
    expect(teamForm("a", matches)).toEqual(["W", "D", "L"]);
    expect(teamForm("b", matches)).toEqual(["L", "D", "W"]);
    expect(teamForm("a", matches, 2)).toEqual(["D", "L"]);
  });
});

describe("calendar", () => {
  it("groups evenings in Rome time and marks the first night of each phase", () => {
    const match = (id: string, kickoffAt: string | null, phaseId: string, roundLabel: string) => ({
      id,
      kickoffAt,
      roundLabel,
      roundNumber: null,
      phaseId,
      phaseName: phaseId === "g" ? "Gironi" : "Play-off",
    });
    const days = groupByDay([
      match("2", "2027-04-04T18:00:00Z", "g", "Giornata 1"),
      match("1", "2027-04-04T14:00:00Z", "g", "Giornata 1"),
      match("3", "2027-04-11T14:00:00Z", "g", "Giornata 2"),
      match("4", "2027-05-09T15:00:00Z", "p", "Play-off"),
      match("5", null, "p", "Ottavi"),
    ]);
    expect(days.map((day) => day.dateKey)).toEqual(["2027-04-04", "2027-04-11", "2027-05-09", null]);
    expect(days[0].matches.map((item) => item.id)).toEqual(["1", "2"]);
    expect(days[0].firstTime).toBe("16:00");
    expect(days[0].lastTime).toBe("20:00");
    expect(days.map((day) => day.startsPhase)).toEqual([true, false, true, false]);
    expect(shortDayLabel("2027-04-04")).toBe("DOM 4 APR");
  });
});

describe("withSharedRank", () => {
  it("shares a position on equal values", () => {
    const ranked = withSharedRank([5, 3, 3, 1], (value) => value);
    expect(ranked.map((item) => item.rank)).toEqual([1, 2, 2, 4]);
  });
});
