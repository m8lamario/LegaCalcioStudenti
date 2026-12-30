import { describe, expect, it } from "vitest";
import { computeCards, computeScorers } from "./match-stats";

describe("match stats", () => {
  it("keeps legacy players in scorers with a masked label", () => {
    const scorers = computeScorers([
      {
        type: "goal",
        playerId: "1",
        teamId: "t",
        playerNumber: 9,
        isLegacy: true,
        publicLabel: "#9 A. B.",
      },
      {
        type: "goal",
        playerId: "1",
        teamId: "t",
        playerNumber: 9,
        isLegacy: true,
        publicLabel: "#9 A. B.",
      },
      {
        type: "goal",
        playerId: "2",
        teamId: "t",
        playerNumber: 7,
        isLegacy: true,
        publicLabel: "#7",
      },
    ]);
    expect(scorers[0]).toMatchObject({ playerId: "1", goals: 2, name: "#9 A. B." });
    expect(scorers[1].name).toBe("#7");
  });

  it("omits imported players when statsAllowed is false", () => {
    const scorers = computeScorers([
      {
        type: "goal",
        playerId: "imp",
        teamId: "t",
        isLegacy: false,
        statsAllowed: false,
        publicLabel: "#10 M. R.",
      },
      {
        type: "goal",
        playerId: "ok",
        teamId: "t",
        isLegacy: false,
        statsAllowed: true,
        publicLabel: "#9 A. B.",
      },
    ]);
    expect(scorers).toHaveLength(1);
    expect(scorers[0]?.playerId).toBe("ok");
  });

  it("counts yellow and red cards using the resolved public label", () => {
    const cards = computeCards([
      {
        type: "yellow_card",
        playerId: "1",
        teamId: "t",
        isLegacy: true,
        publicLabel: "#9 A. B.",
      },
      {
        type: "red_card",
        playerId: "1",
        teamId: "t",
        isLegacy: true,
        publicLabel: "#9 A. B.",
      },
    ]);
    expect(cards[0]).toMatchObject({ yellow: 1, red: 1, name: "#9 A. B." });
  });
});
