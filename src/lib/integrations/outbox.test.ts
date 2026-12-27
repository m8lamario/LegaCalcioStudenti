import { describe, expect, it } from "vitest";
import { backoffMs, latestSkippedPerAggregate, OUTBOX_MAX_ATTEMPTS, outboxRowMatchesCities } from "./outbox";
import { buildLeonessaEnvelope } from "./enqueue";
import { assertNoForbiddenPlayerFields } from "@/lib/matchdays/payload";

describe("outbox", () => {
  it("uses the documented backoff and max attempts", () => {
    expect(backoffMs(0)).toBe(0);
    expect(backoffMs(1)).toBe(30_000);
    expect(backoffMs(2)).toBe(120_000);
    expect(OUTBOX_MAX_ATTEMPTS).toBe(8);
  });

  it("sends only the latest skipped version per aggregate", () => {
    const rows = [
      { aggregateId: "a", sourceVersion: 1, createdAt: new Date("2026-01-01"), id: "old" },
      { aggregateId: "a", sourceVersion: 3, createdAt: new Date("2026-01-03"), id: "new" },
      { aggregateId: "a", sourceVersion: 2, createdAt: new Date("2026-01-02"), id: "mid" },
      { aggregateId: "b", sourceVersion: 1, createdAt: new Date("2026-01-01"), id: "b1" },
    ];
    const latest = latestSkippedPerAggregate(rows);
    expect(latest.map((row) => row.id).sort()).toEqual(["b1", "new"]);
  });

  it("puts the game event id in match.event data without player identifiers", () => {
    const payload = JSON.parse(
      buildLeonessaEnvelope({
        eventId: "outbox-row",
        type: "match.event",
        occurredAt: "2027-04-04T15:00:00.000Z",
        sourceVersion: 8,
        competitionId: "comp",
        editionId: null,
        data: {
          matchId: "m1",
          version: 8,
          eventId: "game-event-id",
          type: "goal",
          minute: 12,
          teamId: "t1",
          goalKind: "regular",
          shootout: false,
          deleted: false,
        },
      }),
    ) as { data: { eventId: string } };
    expect(payload.data.eventId).toBe("game-event-id");
    expect(assertNoForbiddenPlayerFields(payload)).toEqual([]);
  });

  it("keeps retry bytes identical for the same webhook envelope", () => {
    const raw = buildLeonessaEnvelope({
      eventId: "evt",
      type: "match.deleted",
      occurredAt: "2027-04-04T15:00:00.000Z",
      sourceVersion: 4,
      competitionId: "comp",
      editionId: null,
      data: { matchId: "m1", competitionId: "comp", version: 4 },
    });
    expect(raw).toBe(
      buildLeonessaEnvelope({
        eventId: "evt",
        type: "match.deleted",
        occurredAt: "2027-04-04T15:00:00.000Z",
        sourceVersion: 4,
        competitionId: "comp",
        editionId: null,
        data: { matchId: "m1", competitionId: "comp", version: 4 },
      }),
    );
  });

  it("scopes outbox rows to cities by walking aggregate → competition", () => {
    const allowed = {
      competition: new Set(["comp-a"]),
      matchday: new Set(["day-a"]),
      match: new Set(["match-a"]),
    };
    expect(outboxRowMatchesCities({ aggregateType: "competition", aggregateId: "comp-a" }, allowed)).toBe(true);
    expect(outboxRowMatchesCities({ aggregateType: "matchday", aggregateId: "day-a" }, allowed)).toBe(true);
    expect(outboxRowMatchesCities({ aggregateType: "match", aggregateId: "match-a" }, allowed)).toBe(true);
    expect(outboxRowMatchesCities({ aggregateType: "matchday", aggregateId: "day-b" }, allowed)).toBe(false);
    expect(outboxRowMatchesCities({ aggregateType: "competition", aggregateId: "comp-b" }, allowed)).toBe(false);
  });

  it("does not put player identifiers in deletion webhooks", () => {
    const payload = JSON.parse(
      buildLeonessaEnvelope({
        eventId: "evt",
        type: "competition.deleted",
        sourceVersion: null,
        competitionId: "comp",
        editionId: null,
        data: { competitionId: "comp" },
      }),
    );
    expect(assertNoForbiddenPlayerFields(payload)).toEqual([]);
  });
});
