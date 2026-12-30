import type { AckRejected, LeagueRosterMember } from "./types";

export type HoldDecision = "release" | "keep-hold" | "revoke";

export type ReconcileMemberState = {
  registrationId: string;
  sourceVersion: number;
  lastSourceVersion: number;
  rejected: boolean;
  stillOnRoster: boolean;
  eligible: boolean;
};

export function isMemberEligible(member: Pick<LeagueRosterMember, "eligibility" | "userLifecycle">) {
  return member.eligibility === "APPROVED" && member.userLifecycle === "ACTIVE";
}

export function decidePostAckHold(state: ReconcileMemberState): HoldDecision {
  if (state.rejected || !state.stillOnRoster || !state.eligible) return "revoke";
  if (state.sourceVersion < state.lastSourceVersion) return "keep-hold";
  return "release";
}

export function indexRejected(rejected: AckRejected[]) {
  return new Set(rejected.map((item) => item.registrationId));
}

export function groupRosterByTeam(members: LeagueRosterMember[]) {
  const groups = new Map<
    string,
    { teamId: string | null; teamName: string; schoolName: string; members: LeagueRosterMember[] }
  >();
  for (const member of members) {
    const key = member.teamId ?? `unassigned:${member.schoolName}`;
    const current = groups.get(key) ?? {
      teamId: member.teamId,
      teamName: member.teamName,
      schoolName: member.schoolName,
      members: [],
    };
    current.members.push(member);
    groups.set(key, current);
  }
  return [...groups.values()];
}

export function matchLocalPlayer(
  existing: Array<{
    id: string;
    registrationId: string | null;
    number: number | null;
    name: string;
    firstName: string | null;
    displayName: string | null;
  }>,
  member: LeagueRosterMember,
  jerseyNumber: number | null,
) {
  const byReg = existing.find((row) => row.registrationId === member.registrationId);
  if (byReg) return byReg;
  if (jerseyNumber == null) return null;
  const needle = (member.displayName || member.firstName || "").toLowerCase();
  return (
    existing.find((row) => {
      if (row.number !== jerseyNumber) return false;
      if (!needle) return true;
      const hay = `${row.displayName ?? ""} ${row.firstName ?? ""} ${row.name}`.toLowerCase();
      return hay.includes(needle.split(/\s+/)[0] ?? "");
    }) ?? null
  );
}

export type AnonymizedPlayerPatch = {
  name: "Giocatore";
  firstName: null;
  lastName: null;
  displayName: null;
  externalUserId: null;
  eslMemberId: null;
  registrationId: null;
  photoBlobUrl: null;
  photoBlobPathname: null;
  visibilityHold: true;
  consentFullSurname: false;
  consentPhoto: false;
  consentPublicProfile: false;
  consentStats: false;
  consentChannels: false;
  revokedAt: Date;
  erasedAt: Date;
};

export function anonymizeImportedPlayerPatch(at: Date): AnonymizedPlayerPatch {
  return {
    name: "Giocatore",
    firstName: null,
    lastName: null,
    displayName: null,
    externalUserId: null,
    eslMemberId: null,
    registrationId: null,
    photoBlobUrl: null,
    photoBlobPathname: null,
    visibilityHold: true,
    consentFullSurname: false,
    consentPhoto: false,
    consentPublicProfile: false,
    consentStats: false,
    consentChannels: false,
    revokedAt: at,
    erasedAt: at,
  };
}

export function snapshotFromMember(member: LeagueRosterMember, at: Date) {
  const consents = member.consents ?? {
    fullSurnameAllowed: false,
    photoAllowed: false,
    publicProfileAllowed: false,
    statsAllowed: false,
    channelsAllowed: false,
    majorityState: "minor",
  };
  return {
    externalUserId: member.externalUserId,
    eslMemberId: member.eslMemberId,
    registrationId: member.registrationId,
    editionId: member.editionId,
    firstName: member.firstName,
    lastName: consents.fullSurnameAllowed ? member.lastName : null,
    displayName: member.displayName,
    rosterRole: member.rosterRole,
    eligibility: member.eligibility,
    registrationStatus: member.eligibility === "APPROVED" ? "APPROVED" : member.eligibility,
    userLifecycle: member.userLifecycle,
    sourceUpdatedAt: member.sourceUpdatedAt ? new Date(member.sourceUpdatedAt) : at,
    consentFullSurname: consents.fullSurnameAllowed === true,
    consentPhoto: consents.photoAllowed === true,
    consentPublicProfile: consents.publicProfileAllowed === true,
    consentStats: consents.statsAllowed === true,
    consentChannels: consents.channelsAllowed === true,
    majorityState: consents.majorityState ?? null,
  };
}

export function findMissingFromRefresh(
  importedRegistrationIds: string[],
  refreshed: LeagueRosterMember[],
) {
  const present = new Set(refreshed.map((item) => item.registrationId));
  return importedRegistrationIds.filter((id) => !present.has(id));
}
