import { describe, expect, it } from "vitest";
import { assertNoForbiddenPlayerFields, buildLcsPassMatchdayPayload } from "@/lib/matchdays/payload";
import { buildLeonessaEnvelope } from "@/lib/integrations/enqueue";
import { assertNoSensitivePlayerPii, publicPlayerDto, resolvePublicPlayerView } from "@/lib/player-visibility";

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
    expect(
      assertNoForbiddenPlayerFields({
        externalUserId: "usr_example",
        email: "player@example.test",
        firstName: "Mario",
      }).length,
    ).toBeGreaterThan(0);
  });

  it("keeps public player props free of platform ids and raw names", () => {
    const dto = publicPlayerDto(
      resolvePublicPlayerView(
        {
          id: "player-1",
          name: "Giocatore",
          number: 10,
          firstName: "Mario",
          lastName: "Rossi",
          displayName: "Mario R.",
          importedAt: new Date(),
          registrationId: "reg-example",
          registrationStatus: "APPROVED",
          userLifecycle: "ACTIVE",
          consentPublicProfile: true,
          consentFullSurname: true,
          consentPhoto: true,
          consentStats: true,
          consentChannels: true,
        },
        { showPublicProfile: true, showStats: true, showPhoto: true },
        { eventsEnabled: true },
      ),
    );
    expect(assertNoSensitivePlayerPii(dto)).toEqual([]);
    expect(JSON.stringify(dto)).not.toContain("reg-example");
    expect(JSON.stringify(dto)).not.toContain("externalUserId");
  });
});
