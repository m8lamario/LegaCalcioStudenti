import { LCS_PASS_MATCHDAY_BODY_MAX_BYTES } from "@/lib/s2s/hmac";
import { formatIsoOffset, ROME_TIMEZONE } from "./iso";
import {
  accessPolicyToJson,
  matchdayStatusToJson,
  phaseKindMatchesPolicy,
  windowStatusToJson,
  type AccessPolicyDb,
  type MatchdayStatusDb,
  type PhaseKind,
  type WindowStatusDb,
} from "./policy";

export const MAX_WINDOWS = 100;
export const MAX_LABEL_CHARS = 120;

export class MatchdayPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MatchdayPayloadError";
  }
}

export type MatchdayWindowInput = {
  id: string;
  venueId: string;
  venueName: string;
  date: string;
  gateOpensAt: Date;
  gateClosesAt: Date;
  staffCheckInFrom: Date;
  staffCheckInUntil: Date;
  status: WindowStatusDb;
};

export type MatchdayPayloadInput = {
  sourceVersion: number;
  editionId: string;
  competitionId: string;
  phaseId: string;
  phaseKind: PhaseKind;
  number: number;
  label: string;
  accessPolicy: AccessPolicyDb;
  status: MatchdayStatusDb | "CANCELLED_FORCE";
  windows: MatchdayWindowInput[];
};

export type LcsPassWindowJson = {
  externalWindowId: string;
  venueId: string;
  venueName: string;
  date: string;
  gateOpensAt: string;
  gateClosesAt: string;
  staffCheckInFrom: string;
  staffCheckInUntil: string;
  status: "SCHEDULED" | "OPEN" | "CLOSED";
};

export type LcsPassMatchdayJson = {
  sourceVersion: number;
  editionId: string;
  competitionId: string;
  phaseId: string;
  phaseKind: PhaseKind;
  number: number;
  label: string;
  accessPolicy: "GROUP_FREE" | "KNOCKOUT_PAID";
  status: "SCHEDULED" | "ACTIVE" | "CLOSED" | "CANCELLED";
  timezone: typeof ROME_TIMEZONE;
  windows: LcsPassWindowJson[];
};

const PLAYER_KEYS = [
  "name",
  "playerName",
  "publicationConsent",
  "playerId",
  "assistPlayerId",
  "playerOutId",
  "shirtNumber",
  "photo",
  "externalUserId",
  "external_user_id",
  "registrationId",
  "registration_id",
  "eslMemberId",
  "esl_member_id",
  "email",
  "firstName",
  "lastName",
  "displayName",
  "consentFullSurname",
  "consentPhoto",
  "consentPublicProfile",
  "consentStats",
  "consentChannels",
] as const;

export function sendableWindows(windows: MatchdayWindowInput[]): MatchdayWindowInput[] {
  return windows.filter((window) => windowStatusToJson(window.status) !== null);
}

export function buildLcsPassMatchdayPayload(
  input: MatchdayPayloadInput,
  options?: { cancelled?: boolean },
): { payload: LcsPassMatchdayJson; raw: string } {
  const cancelled = Boolean(options?.cancelled) || input.status === "cancelled" || input.status === "CANCELLED_FORCE";
  const status = cancelled
    ? "CANCELLED"
    : matchdayStatusToJson(input.status === "CANCELLED_FORCE" ? "cancelled" : input.status);
  if (!status) {
    throw new MatchdayPayloadError("Le bozze non si inviano a lcs-pass.");
  }

  const editionId = input.editionId.trim();
  if (!editionId) {
    throw new MatchdayPayloadError("editionId è obbligatorio per l'invio a lcs-pass.");
  }
  if (input.label.length > MAX_LABEL_CHARS) {
    throw new MatchdayPayloadError(`La label della giornata supera i ${MAX_LABEL_CHARS} caratteri.`);
  }
  if (!Number.isInteger(input.sourceVersion) || input.sourceVersion < 1) {
    throw new MatchdayPayloadError("sourceVersion deve essere un intero positivo.");
  }

  const accessPolicy = accessPolicyToJson(input.accessPolicy);
  if (!phaseKindMatchesPolicy(input.phaseKind, accessPolicy)) {
    throw new MatchdayPayloadError("phaseKind e accessPolicy non sono coerenti.");
  }

  const windows = cancelled ? [] : sendableWindows(input.windows);
  if (windows.length > MAX_WINDOWS) {
    throw new MatchdayPayloadError(`Una giornata può avere al massimo ${MAX_WINDOWS} finestre.`);
  }
  if (!cancelled && windows.length === 0) {
    throw new MatchdayPayloadError("Una giornata senza finestre non si invia a lcs-pass.");
  }

  const seen = new Set<string>();
  const windowJson: LcsPassWindowJson[] = windows.map((window) => {
    if (seen.has(window.id)) {
      throw new MatchdayPayloadError("Le finestre devono avere externalWindowId unici.");
    }
    seen.add(window.id);
    if (window.venueName.length > MAX_LABEL_CHARS) {
      throw new MatchdayPayloadError(`Il nome impianto supera i ${MAX_LABEL_CHARS} caratteri.`);
    }
    if (!(window.gateOpensAt < window.gateClosesAt)) {
      throw new MatchdayPayloadError("gateOpensAt deve precedere gateClosesAt.");
    }
    if (!(window.staffCheckInFrom < window.staffCheckInUntil)) {
      throw new MatchdayPayloadError("staffCheckInFrom deve precedere staffCheckInUntil.");
    }
    const jsonStatus = windowStatusToJson(window.status);
    if (!jsonStatus) {
      throw new MatchdayPayloadError("Una finestra annullata o in bozza non entra nello snapshot.");
    }
    return {
      externalWindowId: window.id,
      venueId: window.venueId,
      venueName: window.venueName,
      date: window.date,
      gateOpensAt: formatIsoOffset(window.gateOpensAt),
      gateClosesAt: formatIsoOffset(window.gateClosesAt),
      staffCheckInFrom: formatIsoOffset(window.staffCheckInFrom),
      staffCheckInUntil: formatIsoOffset(window.staffCheckInUntil),
      status: jsonStatus,
    };
  });

  const payload: LcsPassMatchdayJson = {
    sourceVersion: input.sourceVersion,
    editionId,
    competitionId: input.competitionId,
    phaseId: input.phaseId,
    phaseKind: input.phaseKind,
    number: input.number,
    label: input.label,
    accessPolicy,
    status,
    timezone: ROME_TIMEZONE,
    windows: windowJson,
  };

  const raw = JSON.stringify(payload);
  const bytes = Buffer.byteLength(raw, "utf8");
  if (bytes > LCS_PASS_MATCHDAY_BODY_MAX_BYTES) {
    throw new MatchdayPayloadError(
      `Il payload della giornata supera i 64 KiB (${bytes} byte). Riduci finestre o testi.`,
    );
  }
  return { payload, raw };
}

export function assertNoForbiddenPlayerFields(value: unknown, path = "$"): string[] {
  const hits: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      hits.push(...assertNoForbiddenPlayerFields(item, `${path}[${index}]`));
    });
    return hits;
  }
  if (!value || typeof value !== "object") return hits;
  for (const [key, nested] of Object.entries(value)) {
    if ((PLAYER_KEYS as readonly string[]).includes(key)) {
      hits.push(`${path}.${key}`);
    }
    hits.push(...assertNoForbiddenPlayerFields(nested, `${path}.${key}`));
  }
  return hits;
}
