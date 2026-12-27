import { describe, expect, it } from "vitest";
import { assertNoForbiddenPlayerFields, buildLcsPassMatchdayPayload } from "@/lib/matchdays/payload";
import { buildLeonessaEnvelope } from "@/lib/integrations/enqueue";

describe("privacy payload blocco 1", () => {
  it("fails if an S2S or webhook payload contains player PII keys", () => {
    const lcsPass = buildLcsPassMatchdayPayload({
      sourceVersion: 1,
      editionId: "ed",
      competitionId: "c",
      phaseId: "p",
      phaseKind: "group",
      number: 1,
      label: "Giornata 1",
      accessPolicy: "group_free",
      status: "scheduled",
      windows: [
        {
          id: "w",
          venueId: "v",
          venueName: "Campo",
          date: "2027-04-04",
          gateOpensAt: new Date("2027-04-04T14:00:00+02:00"),
          gateClosesAt: new Date("2027-04-04T18:00:00+02:00"),
          staffCheckInFrom: new Date("2027-04-04T13:00:00+02:00"),
          staffCheckInUntil: new Date("2027-04-04T19:00:00+02:00"),
          status: "scheduled",
        },
      ],
    }).payload;

    const live = {
      matchId: "m",
      events: [{ eventId: "e", type: "goal", minute: 12, teamId: "t", goalKind: "regular", deleted: false }],
    };
    const webhook = JSON.parse(
      buildLeonessaEnvelope({
        eventId: "outbox",
        type: "match.event",
        sourceVersion: 2,
        competitionId: "c",
        editionId: null,
        data: { ...live.events[0], eventId: "game-event-id" },
      }),
    );

    for (const payload of [lcsPass, live, webhook]) {
      expect(assertNoForbiddenPlayerFields(payload)).toEqual([]);
    }

    expect(
      assertNoForbiddenPlayerFields({ playerName: "Mario", publicationConsent: true, name: "x" }).length,
    ).toBeGreaterThan(0);
  });
});
