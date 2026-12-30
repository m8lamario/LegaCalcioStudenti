import { describe, expect, it } from "vitest";
import {
  anonymizeImportedPlayerPatch,
  decidePostAckHold,
  findMissingFromRefresh,
  groupRosterByTeam,
  indexRejected,
  snapshotFromMember,
} from "./import-core";
import { chunkArray, type LeagueRosterMember } from "./types";

function member(overrides: Partial<LeagueRosterMember> = {}): LeagueRosterMember {
  return {
    externalUserId: "user-1",
    eslMemberId: "esl-1",
    registrationId: "reg-1",
    editionId: "ed-1",
    teamId: "team-ext",
    category: "PLAYER",
    displayName: "Mario R.",
    firstName: "Mario",
    lastName: "Rossi",
    teamName: "Liceo A",
    schoolName: "Liceo A",
    jerseyNumber: "10",
    rosterRole: "Attaccante",
    editionLabel: "2026",
    eligibility: "APPROVED",
    userLifecycle: "ACTIVE",
    sourceVersion: 3,
    sourceUpdatedAt: "2026-12-30T10:00:00.000Z",
    consents: {
      fullSurnameAllowed: true,
      photoAllowed: true,
      publicProfileAllowed: true,
      statsAllowed: true,
      channelsAllowed: true,
      majorityState: "adult",
    },
    ...overrides,
  };
}

describe("import rose core", () => {
  it("groups by teamId for admin preview", () => {
    const groups = groupRosterByTeam([
      member({ registrationId: "a", teamId: "t1", teamName: "A" }),
      member({ registrationId: "b", teamId: "t1", teamName: "A" }),
      member({ registrationId: "c", teamId: "t2", teamName: "B", schoolName: "B" }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.members).toHaveLength(2);
  });

  it("keeps visibility_hold when ack is rejected or member vanished in post-ack race", () => {
    expect(
      decidePostAckHold({
        registrationId: "reg-1",
        sourceVersion: 3,
        lastSourceVersion: 3,
        rejected: true,
        stillOnRoster: true,
        eligible: true,
      }),
    ).toBe("revoke");
    expect(
      decidePostAckHold({
        registrationId: "reg-1",
        sourceVersion: 3,
        lastSourceVersion: 3,
        rejected: false,
        stillOnRoster: false,
        eligible: true,
      }),
    ).toBe("revoke");
  });

  it("does not release hold if an inbound cursor is already newer", () => {
    expect(
      decidePostAckHold({
        registrationId: "reg-1",
        sourceVersion: 3,
        lastSourceVersion: 5,
        rejected: false,
        stillOnRoster: true,
        eligible: true,
      }),
    ).toBe("keep-hold");
  });

  it("releases hold only after a successful post-ack reconcile", () => {
    expect(
      decidePostAckHold({
        registrationId: "reg-1",
        sourceVersion: 4,
        lastSourceVersion: 3,
        rejected: false,
        stillOnRoster: true,
        eligible: true,
      }),
    ).toBe("release");
  });

  it("finds members missing from the post-ack GET /roster refresh", () => {
    expect(findMissingFromRefresh(["reg-1", "reg-2"], [member({ registrationId: "reg-1" })])).toEqual(["reg-2"]);
  });

  it("clears personal data on unack erasure while leaving a tombstone patch", () => {
    const patch = anonymizeImportedPlayerPatch(new Date("2026-12-30T12:00:00.000Z"));
    expect(patch.name).toBe("Giocatore");
    expect(patch.firstName).toBeNull();
    expect(patch.externalUserId).toBeNull();
    expect(patch.registrationId).toBeNull();
    expect(patch.visibilityHold).toBe(true);
    expect(patch.consentPublicProfile).toBe(false);
  });

  it("stores lastName only when fullSurnameAllowed", () => {
    const denied = snapshotFromMember(member({ consents: { ...member().consents, fullSurnameAllowed: false } }), new Date());
    expect(denied.lastName).toBeNull();
    expect(snapshotFromMember(member(), new Date()).lastName).toBe("Rossi");
  });

  it("indexes rejected ack registration ids", () => {
    expect(indexRejected([{ registrationId: "reg-9", applied: false, code: "NOT_ELIGIBLE" }]).has("reg-9")).toBe(true);
  });

  it("never sends more than 100 members in a single ack payload", () => {
    expect(chunkArray(Array.from({ length: 101 }, (_, i) => i), 100)[0]).toHaveLength(100);
  });
});
