export const PIATTAFORMA_S2S_PREFIX = "/api/s2s/lega-calcio-studenti";
export const IMPORT_ACK_CHUNK_SIZE = 100;

export type RosterCategory = "PLAYER" | "STAFF";

export type LeagueConsentFlags = {
  fullSurnameAllowed: boolean;
  photoAllowed: boolean;
  publicProfileAllowed: boolean;
  statsAllowed: boolean;
  channelsAllowed: boolean;
  majorityState: "minor" | "majority_review_pending" | "adult" | string;
};

export type LeagueEdition = {
  editionId: string;
  competitionName: string;
  editionName: string;
  year: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
};

export type LeagueTeam = {
  teamId: string;
  teamName: string;
  schoolName: string;
  approvedPlayerCount: number;
  approvedStaffCount: number;
};

export type LeagueRosterMember = {
  externalUserId: string;
  eslMemberId: string;
  registrationId: string;
  editionId: string;
  teamId: string | null;
  category: RosterCategory;
  displayName: string;
  firstName: string;
  lastName: string | null;
  teamName: string;
  schoolName: string;
  jerseyNumber: string | null;
  rosterRole: string | null;
  editionLabel: string;
  eligibility: string;
  userLifecycle: string;
  sourceVersion: number;
  sourceUpdatedAt: string;
  consents: LeagueConsentFlags;
};

export type AckMember = {
  externalUserId: string;
  registrationId: string;
  category: RosterCategory;
  sourceVersion: number;
};

export type UnackMember = {
  externalUserId: string;
  registrationId: string;
  category: RosterCategory;
};

export type AckRejected = {
  registrationId: string;
  applied: false;
  code: string;
};

export type AckResult = {
  applied: boolean;
  accepted: number;
  rejected: AckRejected[];
};

export type AccountMatchResult =
  | { result: "linked"; externalUserId: string; roles: string[] }
  | { result: "not_matched" };

export type OtpRequestResult = {
  accepted: boolean;
  challengeId: string;
  expiresInSeconds: number;
};

export type OtpVerifyResult = {
  linked: boolean;
  externalUserId: string;
  roles: string[];
};

export type AccountLinkStatus = {
  linked: boolean;
  externalUserId: string | null;
  roles: string[];
};

export type PiattaformaError = {
  status: number;
  code: string;
  retryAfter?: number;
};

export class PiattaformaClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryAfter?: number;

  constructor(error: PiattaformaError) {
    super(error.code);
    this.name = "PiattaformaClientError";
    this.status = error.status;
    this.code = error.code;
    this.retryAfter = error.retryAfter;
  }
}

export type RosterQuery = {
  editionId: string;
  teamId?: string | null;
  schoolId?: string | null;
  category?: RosterCategory | null;
  includeStaff?: boolean;
  eligibility?: string | null;
  role?: string | null;
  updatedSince?: string | null;
  cursor?: string | null;
  limit?: number;
};

export function chunkArray<T>(items: T[], size = IMPORT_ACK_CHUNK_SIZE): T[][] {
  if (size < 1) throw new Error("chunk size must be >= 1");
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export function memberToAck(member: LeagueRosterMember): AckMember {
  return {
    externalUserId: member.externalUserId,
    registrationId: member.registrationId,
    category: member.category,
    sourceVersion: member.sourceVersion,
  };
}

export function memberToUnack(member: Pick<LeagueRosterMember, "externalUserId" | "registrationId" | "category">): UnackMember {
  return {
    externalUserId: member.externalUserId,
    registrationId: member.registrationId,
    category: member.category,
  };
}

export function parseJerseyNumber(value: string | number | null | undefined): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number.parseInt(String(value), 10);
  if (!Number.isInteger(n) || n < 0 || n > 99) return null;
  return n;
}
