import { randomUUID } from "node:crypto";
import {
  LCS_SERVICE_ID,
  signOutgoingRequest,
  s2sHeaders,
} from "@/lib/s2s/hmac";
import {
  piattaformaLcsBaseUrl,
  piattaformaLcsS2SKeyId,
  piattaformaLcsS2SSecret,
} from "@/lib/integrations/flags";
import {
  chunkArray,
  IMPORT_ACK_CHUNK_SIZE,
  memberToAck,
  memberToUnack,
  PIATTAFORMA_S2S_PREFIX,
  PiattaformaClientError,
  type AccountLinkStatus,
  type AccountMatchResult,
  type AckMember,
  type AckResult,
  type LeagueEdition,
  type LeagueRosterMember,
  type LeagueTeam,
  type OtpRequestResult,
  type OtpVerifyResult,
  type RosterQuery,
  type UnackMember,
} from "./types";

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export type PiattaformaClientOptions = {
  fetch?: FetchLike;
  baseUrl?: string | null;
  secret?: string | null;
  serviceId?: string;
  timeoutMs?: number;
};

type JsonObject = Record<string, unknown>;

function joinUrl(base: string, pathWithQuery: string) {
  return `${base.replace(/\/$/, "")}${pathWithQuery}`;
}

function queryString(params: Record<string, string | number | boolean | null | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value == null || value === "") continue;
    search.set(key, String(value));
  }
  const raw = search.toString();
  return raw ? `?${raw}` : "";
}

function parseError(status: number, text: string, retryAfterHeader: string | null): PiattaformaClientError {
  let code = `HTTP_${status}`;
  let retryAfter: number | undefined;
  try {
    const parsed = JSON.parse(text) as { error?: { code?: string } };
    if (parsed.error?.code) code = parsed.error.code;
  } catch {
    // keep HTTP code
  }
  if (retryAfterHeader) {
    const n = Number.parseInt(retryAfterHeader, 10);
    if (Number.isFinite(n)) retryAfter = n;
  }
  return new PiattaformaClientError({ status, code, retryAfter });
}

export class PiattaformaLcsClient {
  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;
  private readonly secret: string;
  private readonly serviceId: string;
  private readonly timeoutMs: number;

  constructor(options: PiattaformaClientOptions = {}) {
    const baseUrl = options.baseUrl ?? piattaformaLcsBaseUrl();
    const secret = options.secret ?? piattaformaLcsS2SSecret();
    if (!baseUrl || !secret) {
      throw new PiattaformaClientError({ status: 503, code: "INTEGRATION_MISCONFIGURED" });
    }
    this.fetchImpl = options.fetch ?? fetch;
    this.baseUrl = baseUrl;
    this.secret = secret;
    this.serviceId = options.serviceId ?? piattaformaLcsS2SKeyId() ?? LCS_SERVICE_ID;
    this.timeoutMs = options.timeoutMs ?? 12_000;
  }

  private async request<T>(input: {
    method: "GET" | "POST";
    path: string;
    query?: Record<string, string | number | boolean | null | undefined>;
    body?: unknown;
    idempotencyKey?: string | null;
  }): Promise<T> {
    const pathWithQuery = `${input.path}${queryString(input.query ?? {})}`;
    const rawBody = input.method === "GET" ? "" : JSON.stringify(input.body ?? {});
    const signed = signOutgoingRequest({
      secret: this.secret,
      method: input.method,
      pathWithQuery,
      rawBody,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(joinUrl(this.baseUrl, pathWithQuery), {
        method: input.method,
        headers: s2sHeaders({
          serviceId: this.serviceId,
          timestamp: signed.timestamp,
          nonce: signed.nonce,
          signature: signed.signature,
          idempotencyKey: input.method === "POST" ? input.idempotencyKey ?? randomUUID() : null,
        }),
        body: input.method === "GET" ? undefined : rawBody,
        signal: controller.signal,
      });
      const text = await response.text();
      if (!response.ok) {
        throw parseError(response.status, text, response.headers.get("retry-after"));
      }
      if (!text) return {} as T;
      return JSON.parse(text) as T;
    } catch (error) {
      if (error instanceof PiattaformaClientError) throw error;
      throw new PiattaformaClientError({ status: 0, code: "NETWORK" });
    } finally {
      clearTimeout(timer);
    }
  }

  async listEditions(input?: { activeOnly?: boolean; cursor?: string | null; limit?: number }) {
    const pages: LeagueEdition[] = [];
    let cursor = input?.cursor ?? null;
    do {
      const page = await this.request<{ editions: LeagueEdition[]; nextCursor: string | null }>({
        method: "GET",
        path: `${PIATTAFORMA_S2S_PREFIX}/editions`,
        query: {
          activeOnly: input?.activeOnly === false ? undefined : "true",
          cursor,
          limit: input?.limit ?? 100,
        },
      });
      pages.push(...(page.editions ?? []));
      cursor = page.nextCursor;
      if (input?.cursor) break;
    } while (cursor);
    return pages;
  }

  async listEditionTeams(editionId: string) {
    const teams: LeagueTeam[] = [];
    let cursor: string | null = null;
    let page: { editionId: string; teams: LeagueTeam[]; nextCursor: string | null };
    do {
      page = await this.request<{
        editionId: string;
        teams: LeagueTeam[];
        nextCursor: string | null;
      }>({
        method: "GET",
        path: `${PIATTAFORMA_S2S_PREFIX}/editions/${encodeURIComponent(editionId)}/teams`,
        query: { cursor, limit: 100 },
      });
      teams.push(...(page.teams ?? []));
      cursor = page.nextCursor;
    } while (cursor);
    return teams;
  }

  async getRosterPage(query: RosterQuery) {
    return this.request<{
      members: LeagueRosterMember[];
      nextCursor: string | null;
      exportedAt: string;
    }>({
      method: "GET",
      path: `${PIATTAFORMA_S2S_PREFIX}/roster`,
      query: {
        editionId: query.editionId,
        teamId: query.teamId,
        category: query.category,
        includeStaff: query.includeStaff ? "true" : undefined,
        cursor: query.cursor,
        limit: query.limit ?? 100,
      },
    });
  }

  async getRoster(query: RosterQuery) {
    const members: LeagueRosterMember[] = [];
    let cursor = query.cursor ?? null;
    do {
      const page = await this.getRosterPage({ ...query, cursor, limit: query.limit ?? 100 });
      members.push(...(page.members ?? []));
      cursor = page.nextCursor;
      if (query.cursor) break;
    } while (cursor);
    return this.filterRosterMembers(members, query);
  }

  filterRosterMembers(members: LeagueRosterMember[], query: RosterQuery) {
    const updatedSince = query.updatedSince ? Date.parse(query.updatedSince) : null;
    return members.filter((member) => {
      if (query.teamId && member.teamId !== query.teamId) return false;
      if (query.eligibility && member.eligibility !== query.eligibility) return false;
      if (query.role && member.rosterRole !== query.role) return false;
      if (query.schoolId && member.teamId !== query.schoolId && member.schoolName !== query.schoolId) {
        // schoolId is not in the roster payload; callers should filter via team mapping.
      }
      if (updatedSince != null && !Number.isNaN(updatedSince)) {
        const source = Date.parse(member.sourceUpdatedAt);
        if (!Number.isNaN(source) && source < updatedSince) return false;
      }
      return true;
    });
  }

  async importAck(editionId: string, members: AckMember[], idempotencyKey?: string) {
    if (members.length === 0) {
      return { applied: true, accepted: 0, rejected: [] } satisfies AckResult;
    }
    if (members.length > IMPORT_ACK_CHUNK_SIZE) {
      throw new PiattaformaClientError({ status: 400, code: "ACK_CHUNK_TOO_LARGE" });
    }
    return this.request<AckResult>({
      method: "POST",
      path: `${PIATTAFORMA_S2S_PREFIX}/roster/import-ack`,
      body: { editionId, members },
      idempotencyKey: idempotencyKey ?? `ack:${editionId}:${randomUUID()}`,
    });
  }

  async importAckAll(editionId: string, members: AckMember[]) {
    const chunks = chunkArray(members, IMPORT_ACK_CHUNK_SIZE);
    const rejected: AckResult["rejected"] = [];
    let accepted = 0;
    for (const [index, chunk] of chunks.entries()) {
      const result = await this.importAck(editionId, chunk, `ack:${editionId}:${index}:${chunk.length}`);
      accepted += result.accepted;
      rejected.push(...(result.rejected ?? []));
    }
    return { applied: true, accepted, rejected, chunks: chunks.length } as AckResult & { chunks: number };
  }

  async importUnack(editionId: string, members: UnackMember[], idempotencyKey?: string) {
    if (members.length === 0) {
      return { applied: true, accepted: 0, rejected: [] } satisfies AckResult;
    }
    if (members.length > IMPORT_ACK_CHUNK_SIZE) {
      throw new PiattaformaClientError({ status: 400, code: "UNACK_CHUNK_TOO_LARGE" });
    }
    return this.request<AckResult>({
      method: "POST",
      path: `${PIATTAFORMA_S2S_PREFIX}/roster/import-unack`,
      body: { editionId, members },
      idempotencyKey: idempotencyKey ?? `unack:${editionId}:${randomUUID()}`,
    });
  }

  async importUnackAll(editionId: string, members: UnackMember[]) {
    const chunks = chunkArray(members, IMPORT_ACK_CHUNK_SIZE);
    const rejected: AckResult["rejected"] = [];
    let accepted = 0;
    for (const [index, chunk] of chunks.entries()) {
      const result = await this.importUnack(editionId, chunk, `unack:${editionId}:${index}:${chunk.length}`);
      accepted += result.accepted;
      rejected.push(...(result.rejected ?? []));
    }
    return { applied: true, accepted, rejected, chunks: chunks.length } as AckResult & { chunks: number };
  }

  async matchAccount(input: {
    leagueAccountId: string;
    editionId: string;
    email: string;
    emailVerified: boolean;
  }) {
    return this.request<AccountMatchResult>({
      method: "POST",
      path: `${PIATTAFORMA_S2S_PREFIX}/account-links/match`,
      body: input,
      idempotencyKey: `match:${input.leagueAccountId}:${input.editionId}`,
    });
  }

  async requestOtp(input: { leagueAccountId: string; registrationId: string; editionId: string }) {
    return this.request<OtpRequestResult>({
      method: "POST",
      path: `${PIATTAFORMA_S2S_PREFIX}/account-links/otp/request`,
      body: input,
      idempotencyKey: `otp-req:${input.leagueAccountId}:${input.registrationId}`,
    });
  }

  async verifyOtp(input: { leagueAccountId: string; challengeId: string; code: string }) {
    return this.request<OtpVerifyResult>({
      method: "POST",
      path: `${PIATTAFORMA_S2S_PREFIX}/account-links/otp/verify`,
      body: input,
      idempotencyKey: `otp-ver:${input.leagueAccountId}:${input.challengeId}`,
    });
  }

  async getAccountLinkStatus(input: { leagueAccountId: string; editionId?: string | null }) {
    return this.request<AccountLinkStatus>({
      method: "GET",
      path: `${PIATTAFORMA_S2S_PREFIX}/account-links/status`,
      query: { leagueAccountId: input.leagueAccountId, editionId: input.editionId },
    });
  }

  async unlinkAccount(input: { leagueAccountId: string; externalUserId: string }) {
    return this.request<{ unlinked: boolean }>({
      method: "POST",
      path: `${PIATTAFORMA_S2S_PREFIX}/account-links/unlink`,
      body: input,
      idempotencyKey: `unlink:${input.leagueAccountId}:${input.externalUserId}`,
    });
  }
}

export function createPiattaformaClient(options?: PiattaformaClientOptions) {
  return new PiattaformaLcsClient(options);
}

export function ackMembersFromRoster(members: LeagueRosterMember[]) {
  return members.map(memberToAck);
}

export function unackMembersFromRoster(
  members: Pick<LeagueRosterMember, "externalUserId" | "registrationId" | "category">[],
) {
  return members.map(memberToUnack);
}

export type { JsonObject };
