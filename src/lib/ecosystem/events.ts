import { and, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  competitions,
  ecosystemEventCursors,
  importedStaff,
  matches,
  pendingBlobDeletions,
  playerAccountLinks,
  playerSessions,
  players,
  teams,
} from "@/db/schema";
import { revalidatePlayerSurfacesImmediate } from "@/lib/admin/revalidate";
import { type BlobDeleteFn } from "@/lib/blob-photos";
import {
  enqueueLeonessaPlayerErased,
  enqueueLeonessaPlayerVisibilityUpdated,
  enqueueLeonessaRosterUpdated,
} from "@/lib/integrations/enqueue";
import { isLeonessaPrivacyWebhooksEnabled } from "@/lib/integrations/flags";
import { deliverDueOutbox } from "@/lib/integrations/deliver";
import { jsonS2SOk, jsonS2SServerError, S2SError } from "@/lib/s2s/errors";

export const REGISTRATION_EVENT_TYPES = [
  "ROSTER_UPSERT",
  "REGISTRATION_SUSPENDED",
  "REGISTRATION_REVOKED",
  "CONSENT_UPDATED",
  "MAJORITY_REVIEW_PENDING",
  "MAJORITY_REVIEW_COMPLETED",
] as const;

export const USER_EVENT_TYPES = ["ACCOUNT_ERASED", "ACCOUNT_LINK_REVOKED"] as const;

export const ECOSYSTEM_EVENT_TYPES = [...REGISTRATION_EVENT_TYPES, ...USER_EVENT_TYPES] as const;

export type EcosystemEventType = (typeof ECOSYSTEM_EVENT_TYPES)[number];

export type CursorAction = "noop" | "apply" | "revalidate-only";

const envelopeSchema = z.object({
  eventId: z.string().min(1),
  type: z.enum(ECOSYSTEM_EVENT_TYPES),
  occurredAt: z.string().min(1),
  externalUserId: z.string().min(1),
  editionId: z.string().nullable().optional(),
  registrationId: z.string().nullable().optional(),
  category: z.string().optional(),
  sourceVersion: z.number().int().nonnegative(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export type EcosystemEnvelope = z.infer<typeof envelopeSchema>;

export type CursorRow = {
  scope: "registration" | "user";
  scopeId: string;
  lastSourceVersion: number;
  erased: boolean;
  cacheInvalidatedAt: Date | null;
};

export type EcosystemPlayer = {
  id: string;
  teamId: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  externalUserId: string | null;
  registrationId: string | null;
  editionId: string | null;
  rosterRole: string | null;
  eligibility: string | null;
  registrationStatus: string | null;
  userLifecycle: string | null;
  visibilityHold: boolean;
  consentFullSurname: boolean;
  consentPhoto: boolean;
  consentPublicProfile: boolean;
  consentStats: boolean;
  consentChannels: boolean;
  majorityState: string | null;
  photoBlobUrl: string | null;
  photoBlobPathname: string | null;
  revokedAt: Date | null;
  erasedAt: Date | null;
  version: number;
};

export type EcosystemStaff = {
  id: string;
  teamId: string | null;
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  externalUserId: string | null;
  registrationId: string | null;
  registrationStatus: string | null;
  visibilityHold: boolean;
  consentFullSurname: boolean;
  consentPhoto: boolean;
  consentPublicProfile: boolean;
  consentStats: boolean;
  consentChannels: boolean;
  revokedAt: Date | null;
  erasedAt: Date | null;
};

export type PendingBlobDeletion = {
  blobUrl: string;
  pathname: string | null;
  lastError: string | null;
};

export type PrivacyWebhook =
  | {
      kind: "player.erased";
      playerId: string;
      competitionId: string;
      teamId: string;
      editionId: string | null;
      version: number;
      competitionStatus: string | null;
    }
  | {
      kind: "player.visibility_updated";
      playerId: string;
      competitionId: string;
      teamId: string;
      editionId: string | null;
      visible: boolean;
      version: number;
    }
  | {
      kind: "roster.updated";
      competitionId: string;
      editionId: string | null;
      teamIds: string[];
      sourceVersion: number;
    };

export type EcosystemRepo = {
  getCursor(scope: "registration" | "user", scopeId: string): Promise<CursorRow | null>;
  upsertCursor(row: CursorRow): Promise<void>;
  listPlayersByRegistration(registrationId: string): Promise<EcosystemPlayer[]>;
  listPlayersByExternalUser(externalUserId: string): Promise<EcosystemPlayer[]>;
  listStaffByRegistration(registrationId: string): Promise<EcosystemStaff[]>;
  listStaffByExternalUser(externalUserId: string): Promise<EcosystemStaff[]>;
  updatePlayer(id: string, patch: Partial<EcosystemPlayer>): Promise<EcosystemPlayer | null>;
  updateStaff(id: string, patch: Partial<EcosystemStaff>): Promise<EcosystemStaff | null>;
  listLinkedAccountIds(externalUserId: string): Promise<string[]>;
  revokeLinks(externalUserId: string, at: Date): Promise<void>;
  deleteSessions(accountIds: string[]): Promise<void>;
  queueBlobDeletion(row: PendingBlobDeletion): Promise<void>;
  listTeams(teamIds: string[]): Promise<{ id: string; competitionId: string }[]>;
  listMatchIdsForTeams(teamIds: string[]): Promise<string[]>;
  listCompetitions(ids: string[]): Promise<{ id: string; editionId: string | null; status: string }[]>;
};

export function isRegistrationEvent(type: EcosystemEventType) {
  return (REGISTRATION_EVENT_TYPES as readonly string[]).includes(type);
}

export function shouldImportUnackOnEvent(type: EcosystemEventType) {
  void type;
  return false;
}

export function decideCursorAction(input: {
  type: EcosystemEventType;
  sourceVersion: number;
  lastSourceVersion: number;
  cacheInvalidatedAt: Date | null;
  userErased: boolean;
  cursorExists?: boolean;
}): CursorAction {
  if (input.userErased && isRegistrationEvent(input.type)) {
    return "noop";
  }
  if (input.userErased && input.type === "ACCOUNT_LINK_REVOKED") {
    return input.cacheInvalidatedAt ? "noop" : "revalidate-only";
  }
  const cursorExists = input.cursorExists ?? true;
  if (cursorExists && input.sourceVersion <= input.lastSourceVersion) {
    return input.cacheInvalidatedAt ? "noop" : "revalidate-only";
  }
  return "apply";
}

export function parseEcosystemEnvelope(body: unknown): EcosystemEnvelope {
  const parsed = envelopeSchema.safeParse(body);
  if (!parsed.success) {
    throw new S2SError("INVALID_PAYLOAD");
  }
  const envelope = parsed.data;
  if (isRegistrationEvent(envelope.type) && !envelope.registrationId) {
    throw new S2SError("INVALID_PAYLOAD");
  }
  return envelope;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function boolFlag(value: unknown): boolean {
  return value === true;
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function readConsentSnapshot(data: Record<string, unknown>) {
  return {
    consentFullSurname: boolFlag(data.fullSurnameAllowed ?? data.consentFullSurname),
    consentPhoto: boolFlag(data.photoAllowed ?? data.consentPhoto),
    consentPublicProfile: boolFlag(data.publicProfileAllowed ?? data.consentPublicProfile),
    consentStats: boolFlag(data.statsAllowed ?? data.consentStats),
    consentChannels: boolFlag(data.channelsAllowed ?? data.consentChannels),
  };
}

export function playerVisibleInRoster(player: {
  erasedAt: Date | null;
  revokedAt: Date | null;
  visibilityHold: boolean;
  registrationStatus: string | null;
  userLifecycle: string | null;
}) {
  return (
    !player.erasedAt &&
    !player.revokedAt &&
    !player.visibilityHold &&
    player.registrationStatus === "APPROVED" &&
    player.userLifecycle === "ACTIVE"
  );
}

export type EcosystemEventDeps = {
  repo?: EcosystemRepo;
  deleteBlob?: BlobDeleteFn;
  revalidate?: (input: {
    competitionId: string | null;
    teamIds: string[];
    playerIds: string[];
    matchIds: string[];
  }) => Promise<void>;
  deliverOutbox?: () => Promise<unknown>;
  importUnack?: (registrationId: string) => Promise<void>;
  enqueuePrivacy?: (hooks: PrivacyWebhook[]) => Promise<void>;
  now?: () => Date;
  privacyWebhooksEnabled?: boolean;
};

async function deletePhoto(
  repo: EcosystemRepo,
  player: EcosystemPlayer,
  deleteBlob?: BlobDeleteFn,
) {
  const url = player.photoBlobUrl;
  const pathname = player.photoBlobPathname;
  if (!url && !pathname) return;
  try {
    if (url && deleteBlob) await deleteBlob(url);
    else if (url) {
      const { defaultDeleteBlob } = await import("@/lib/blob-photos");
      await defaultDeleteBlob(url);
    }
  } catch (error) {
    await repo.queueBlobDeletion({
      blobUrl: url || pathname || "",
      pathname,
      lastError: error instanceof Error ? error.message : String(error),
    });
  }
}

export function createDrizzleEcosystemRepo(): EcosystemRepo {
  const db = getDb();
  return {
    async getCursor(scope, scopeId) {
      const [row] = await db
        .select()
        .from(ecosystemEventCursors)
        .where(
          and(eq(ecosystemEventCursors.scope, scope), eq(ecosystemEventCursors.scopeId, scopeId)),
        )
        .limit(1);
      if (!row) return null;
      return {
        scope: row.scope === "user" ? "user" : "registration",
        scopeId: row.scopeId,
        lastSourceVersion: row.lastSourceVersion,
        erased: row.erased,
        cacheInvalidatedAt: row.cacheInvalidatedAt,
      };
    },
    async upsertCursor(row) {
      await db
        .insert(ecosystemEventCursors)
        .values(row)
        .onConflictDoUpdate({
          target: [ecosystemEventCursors.scope, ecosystemEventCursors.scopeId],
          set: {
            lastSourceVersion: row.lastSourceVersion,
            erased: row.erased,
            cacheInvalidatedAt: row.cacheInvalidatedAt,
            updatedAt: new Date(),
          },
        });
    },
    async listPlayersByRegistration(registrationId) {
      return db.select().from(players).where(eq(players.registrationId, registrationId));
    },
    async listPlayersByExternalUser(externalUserId) {
      return db.select().from(players).where(eq(players.externalUserId, externalUserId));
    },
    async listStaffByRegistration(registrationId) {
      return db.select().from(importedStaff).where(eq(importedStaff.registrationId, registrationId));
    },
    async listStaffByExternalUser(externalUserId) {
      return db.select().from(importedStaff).where(eq(importedStaff.externalUserId, externalUserId));
    },
    async updatePlayer(id, patch) {
      const [updated] = await db.update(players).set(patch).where(eq(players.id, id)).returning();
      return updated ?? null;
    },
    async updateStaff(id, patch) {
      const [updated] = await db
        .update(importedStaff)
        .set(patch)
        .where(eq(importedStaff.id, id))
        .returning();
      return updated ?? null;
    },
    async listLinkedAccountIds(externalUserId) {
      const rows = await db
        .select({ playerAccountId: playerAccountLinks.playerAccountId })
        .from(playerAccountLinks)
        .where(
          and(
            eq(playerAccountLinks.externalUserId, externalUserId),
            eq(playerAccountLinks.status, "linked"),
          ),
        );
      return rows.map((row) => row.playerAccountId);
    },
    async revokeLinks(externalUserId, at) {
      await db
        .update(playerAccountLinks)
        .set({ status: "revoked", revokedAt: at })
        .where(
          and(
            eq(playerAccountLinks.externalUserId, externalUserId),
            eq(playerAccountLinks.status, "linked"),
          ),
        );
    },
    async deleteSessions(accountIds) {
      if (accountIds.length === 0) return;
      await db.delete(playerSessions).where(inArray(playerSessions.playerAccountId, accountIds));
    },
    async queueBlobDeletion(row) {
      await db.insert(pendingBlobDeletions).values(row);
    },
    async listTeams(teamIds) {
      if (teamIds.length === 0) return [];
      return db
        .select({ id: teams.id, competitionId: teams.competitionId })
        .from(teams)
        .where(inArray(teams.id, teamIds));
    },
    async listMatchIdsForTeams(teamIds) {
      if (teamIds.length === 0) return [];
      const rows = await db
        .select({ id: matches.id })
        .from(matches)
        .where(or(inArray(matches.homeTeamId, teamIds), inArray(matches.awayTeamId, teamIds)));
      return rows.map((row) => row.id);
    },
    async listCompetitions(ids) {
      if (ids.length === 0) return [];
      return db
        .select({ id: competitions.id, editionId: competitions.editionId, status: competitions.status })
        .from(competitions)
        .where(inArray(competitions.id, ids));
    },
  };
}

export function createMemoryEcosystemRepo(seed?: {
  cursors?: CursorRow[];
  players?: EcosystemPlayer[];
  staff?: EcosystemStaff[];
  links?: { externalUserId: string; playerAccountId: string; status: string }[];
  sessions?: { playerAccountId: string }[];
  teams?: { id: string; competitionId: string }[];
  matches?: { id: string; homeTeamId: string | null; awayTeamId: string | null }[];
  competitions?: { id: string; editionId: string | null; status: string }[];
}) {
  const cursors = new Map(
    (seed?.cursors ?? []).map((row) => [`${row.scope}:${row.scopeId}`, { ...row }]),
  );
  const playerRows = (seed?.players ?? []).map((row) => ({ ...row }));
  const staffRows = (seed?.staff ?? []).map((row) => ({ ...row }));
  const links = (seed?.links ?? []).map((row) => ({ ...row }));
  const sessions = (seed?.sessions ?? []).map((row) => ({ ...row }));
  const pendingBlobs: PendingBlobDeletion[] = [];
  const repo: EcosystemRepo & { pendingBlobs: PendingBlobDeletion[]; players: EcosystemPlayer[] } = {
    pendingBlobs,
    players: playerRows,
    async getCursor(scope, scopeId) {
      return cursors.get(`${scope}:${scopeId}`) ?? null;
    },
    async upsertCursor(row) {
      cursors.set(`${row.scope}:${row.scopeId}`, { ...row });
    },
    async listPlayersByRegistration(registrationId) {
      return playerRows.filter((row) => row.registrationId === registrationId);
    },
    async listPlayersByExternalUser(externalUserId) {
      return playerRows.filter((row) => row.externalUserId === externalUserId);
    },
    async listStaffByRegistration(registrationId) {
      return staffRows.filter((row) => row.registrationId === registrationId);
    },
    async listStaffByExternalUser(externalUserId) {
      return staffRows.filter((row) => row.externalUserId === externalUserId);
    },
    async updatePlayer(id, patch) {
      const row = playerRows.find((item) => item.id === id);
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    async updateStaff(id, patch) {
      const row = staffRows.find((item) => item.id === id);
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    async listLinkedAccountIds(externalUserId) {
      return links
        .filter((row) => row.externalUserId === externalUserId && row.status === "linked")
        .map((row) => row.playerAccountId);
    },
    async revokeLinks(externalUserId, at) {
      for (const row of links) {
        if (row.externalUserId === externalUserId && row.status === "linked") {
          row.status = "revoked";
          Object.assign(row, { revokedAt: at });
        }
      }
    },
    async deleteSessions(accountIds) {
      const drop = new Set(accountIds);
      for (let i = sessions.length - 1; i >= 0; i -= 1) {
        if (drop.has(sessions[i].playerAccountId)) sessions.splice(i, 1);
      }
    },
    async queueBlobDeletion(row) {
      pendingBlobs.push(row);
    },
    async listTeams(teamIds) {
      const set = new Set(teamIds);
      return (seed?.teams ?? []).filter((row) => set.has(row.id));
    },
    async listMatchIdsForTeams(teamIds) {
      const set = new Set(teamIds);
      return (seed?.matches ?? [])
        .filter((row) => set.has(row.homeTeamId ?? "") || set.has(row.awayTeamId ?? ""))
        .map((row) => row.id);
    },
    async listCompetitions(ids) {
      const set = new Set(ids);
      return (seed?.competitions ?? []).filter((row) => set.has(row.id));
    },
  };
  return repo;
}

export async function processEcosystemEvent(
  envelope: EcosystemEnvelope,
  deps: EcosystemEventDeps = {},
) {
  const now = deps.now?.() ?? new Date();
  const data = asRecord(envelope.data);
  const repo = deps.repo ?? createDrizzleEcosystemRepo();

  const userCursor = await repo.getCursor("user", envelope.externalUserId);
  const scope = isRegistrationEvent(envelope.type) ? "registration" : "user";
  const scopeId = scope === "registration" ? envelope.registrationId! : envelope.externalUserId;
  const scopedCursor = await repo.getCursor(scope, scopeId);

  const action = decideCursorAction({
    type: envelope.type,
    sourceVersion: envelope.sourceVersion,
    lastSourceVersion: scopedCursor?.lastSourceVersion ?? 0,
    cacheInvalidatedAt: scopedCursor?.cacheInvalidatedAt ?? null,
    userErased: Boolean(userCursor?.erased),
    cursorExists: Boolean(scopedCursor),
  });

  if (action === "noop") {
    return jsonS2SOk({ ok: true, ignored: true, eventId: envelope.eventId });
  }

  let affectedPlayers: EcosystemPlayer[] = [];
  const hooks: PrivacyWebhook[] = [];

  if (action === "apply") {
    if (deps.importUnack && shouldImportUnackOnEvent(envelope.type)) {
      await deps.importUnack(envelope.registrationId ?? "");
    }

    if (isRegistrationEvent(envelope.type)) {
      const playerRows = await repo.listPlayersByRegistration(envelope.registrationId!);
      const staffRows = await repo.listStaffByRegistration(envelope.registrationId!);
      const consents = readConsentSnapshot(data);
      const lastName = consents.consentFullSurname ? textOrNull(data.lastName) : null;
      const photoAllowedNow =
        envelope.type === "MAJORITY_REVIEW_PENDING" ? false : consents.consentPhoto;

      for (const row of playerRows) {
        const patch: Partial<EcosystemPlayer> = { version: row.version + 1 };
        if (envelope.type === "ROSTER_UPSERT") {
          Object.assign(patch, {
            firstName: textOrNull(data.firstName) ?? row.firstName,
            displayName: textOrNull(data.displayName) ?? row.displayName,
            rosterRole: textOrNull(data.rosterRole ?? data.role) ?? row.rosterRole,
            eligibility: textOrNull(data.eligibility) ?? row.eligibility,
            registrationStatus:
              textOrNull(data.registrationStatus ?? data.status) ?? row.registrationStatus,
            userLifecycle: textOrNull(data.userLifecycle) ?? row.userLifecycle,
            editionId: envelope.editionId ?? row.editionId,
            ...consents,
            lastName: consents.consentFullSurname
              ? (textOrNull(data.lastName) ?? row.lastName)
              : null,
          });
        }
        if (
          envelope.type === "REGISTRATION_SUSPENDED" ||
          envelope.type === "REGISTRATION_REVOKED"
        ) {
          Object.assign(patch, {
            registrationStatus: envelope.type === "REGISTRATION_SUSPENDED" ? "SUSPENDED" : "REVOKED",
            visibilityHold: true,
            revokedAt: now,
          });
        }
        if (envelope.type === "CONSENT_UPDATED" || envelope.type === "MAJORITY_REVIEW_COMPLETED") {
          Object.assign(patch, {
            ...consents,
            lastName,
            firstName: textOrNull(data.firstName) ?? row.firstName,
            displayName: textOrNull(data.displayName) ?? row.displayName,
          });
        }
        if (envelope.type === "MAJORITY_REVIEW_PENDING") {
          Object.assign(patch, { majorityState: "majority_review_pending" });
        }
        if (envelope.type === "MAJORITY_REVIEW_COMPLETED") {
          const majorityState = textOrNull(data.majorityState);
          if (majorityState) patch.majorityState = majorityState;
        }
        if (
          (envelope.type === "CONSENT_UPDATED" ||
            envelope.type === "MAJORITY_REVIEW_PENDING" ||
            envelope.type === "MAJORITY_REVIEW_COMPLETED" ||
            envelope.type === "ROSTER_UPSERT") &&
          !photoAllowedNow &&
          (row.photoBlobUrl || row.photoBlobPathname)
        ) {
          patch.photoBlobUrl = null;
          patch.photoBlobPathname = null;
          await deletePhoto(repo, row, deps.deleteBlob);
        }
        const updated = await repo.updatePlayer(row.id, patch);
        if (updated) affectedPlayers.push(updated);
      }

      for (const row of staffRows) {
        const patch: Partial<EcosystemStaff> = {};
        if (
          envelope.type === "REGISTRATION_SUSPENDED" ||
          envelope.type === "REGISTRATION_REVOKED"
        ) {
          Object.assign(patch, {
            registrationStatus: envelope.type === "REGISTRATION_SUSPENDED" ? "SUSPENDED" : "REVOKED",
            visibilityHold: true,
            revokedAt: now,
          });
        }
        if (envelope.type === "CONSENT_UPDATED" || envelope.type === "ROSTER_UPSERT") {
          Object.assign(patch, {
            ...consents,
            lastName: consents.consentFullSurname ? textOrNull(data.lastName) : null,
            firstName: textOrNull(data.firstName) ?? row.firstName,
            displayName: textOrNull(data.displayName) ?? row.displayName,
          });
        }
        if (envelope.type === "MAJORITY_REVIEW_PENDING") {
          patch.visibilityHold = true;
        }
        await repo.updateStaff(row.id, patch);
      }
    } else {
      const playerRows = await repo.listPlayersByExternalUser(envelope.externalUserId);
      const staffRows = await repo.listStaffByExternalUser(envelope.externalUserId);
      if (envelope.type === "ACCOUNT_ERASED") {
        for (const row of playerRows) {
          await deletePhoto(repo, row, deps.deleteBlob);
          const updated = await repo.updatePlayer(row.id, {
            name: "Giocatore",
            firstName: null,
            lastName: null,
            displayName: null,
            consentFullSurname: false,
            consentPhoto: false,
            consentPublicProfile: false,
            consentStats: false,
            consentChannels: false,
            photoBlobUrl: null,
            photoBlobPathname: null,
            visibilityHold: true,
            erasedAt: now,
            version: row.version + 1,
          });
          if (updated) affectedPlayers.push(updated);
        }
        for (const row of staffRows) {
          await repo.updateStaff(row.id, {
            firstName: null,
            lastName: null,
            displayName: null,
            consentFullSurname: false,
            consentPhoto: false,
            consentPublicProfile: false,
            consentStats: false,
            consentChannels: false,
            visibilityHold: true,
            erasedAt: now,
          });
        }
      } else {
        affectedPlayers = playerRows;
        for (const row of playerRows) {
          const updated = await repo.updatePlayer(row.id, { version: row.version + 1 });
          if (updated) {
            const idx = affectedPlayers.findIndex((item) => item.id === row.id);
            if (idx >= 0) affectedPlayers[idx] = updated;
          }
        }
      }
      const accountIds = await repo.listLinkedAccountIds(envelope.externalUserId);
      await repo.revokeLinks(envelope.externalUserId, now);
      await repo.deleteSessions(accountIds);
    }

    await repo.upsertCursor({
      scope,
      scopeId,
      lastSourceVersion: envelope.sourceVersion,
      erased: envelope.type === "ACCOUNT_ERASED" ? true : Boolean(scopedCursor?.erased),
      cacheInvalidatedAt: null,
    });
    if (envelope.type === "ACCOUNT_ERASED") {
      await repo.upsertCursor({
        scope: "user",
        scopeId: envelope.externalUserId,
        lastSourceVersion: envelope.sourceVersion,
        erased: true,
        cacheInvalidatedAt: null,
      });
    }
  }

  if (action === "revalidate-only") {
    affectedPlayers = isRegistrationEvent(envelope.type)
      ? await repo.listPlayersByRegistration(envelope.registrationId!)
      : await repo.listPlayersByExternalUser(envelope.externalUserId);
  }

  const teamIds = [...new Set(affectedPlayers.map((row) => row.teamId).filter(Boolean))];
  const playerIds = affectedPlayers.map((row) => row.id);
  const matchIds = await repo.listMatchIdsForTeams(teamIds);
  const teamRows = await repo.listTeams(teamIds);
  const competitionIds = [...new Set(teamRows.map((row) => row.competitionId))];

  try {
    const revalidate =
      deps.revalidate ??
      (async (input) => {
        await revalidatePlayerSurfacesImmediate(input);
      });
    if (competitionIds.length === 0) {
      await revalidate({ competitionId: null, teamIds, playerIds, matchIds });
    } else {
      for (const competitionId of competitionIds) {
        await revalidate({ competitionId, teamIds, playerIds, matchIds });
      }
    }
  } catch {
    return jsonS2SServerError("CACHE_INVALIDATION_FAILED");
  }

  const erased =
    envelope.type === "ACCOUNT_ERASED" || Boolean(userCursor?.erased) || Boolean(scopedCursor?.erased);
  await repo.upsertCursor({
    scope,
    scopeId,
    lastSourceVersion: Math.max(scopedCursor?.lastSourceVersion ?? 0, envelope.sourceVersion),
    erased,
    cacheInvalidatedAt: now,
  });
  if (envelope.type === "ACCOUNT_ERASED") {
    await repo.upsertCursor({
      scope: "user",
      scopeId: envelope.externalUserId,
      lastSourceVersion: envelope.sourceVersion,
      erased: true,
      cacheInvalidatedAt: now,
    });
  }

  const privacyEnabled = deps.privacyWebhooksEnabled ?? isLeonessaPrivacyWebhooksEnabled();
  if (privacyEnabled && affectedPlayers.length > 0) {
    const competitionRows = await repo.listCompetitions(competitionIds);
    const competitionById = new Map(competitionRows.map((row) => [row.id, row]));
    const teamCompetition = new Map(teamRows.map((row) => [row.id, row.competitionId]));
    const rosterTeams = new Map<string, Set<string>>();
    for (const player of affectedPlayers) {
      const competitionId = teamCompetition.get(player.teamId);
      if (!competitionId) continue;
      const competition = competitionById.get(competitionId);
      const editionId = competition?.editionId ?? player.editionId ?? envelope.editionId ?? null;
      if (envelope.type === "ACCOUNT_ERASED") {
        hooks.push({
          kind: "player.erased",
          playerId: player.id,
          competitionId,
          teamId: player.teamId,
          editionId,
          version: player.version,
          competitionStatus: competition?.status ?? null,
        });
      } else {
        hooks.push({
          kind: "player.visibility_updated",
          playerId: player.id,
          competitionId,
          teamId: player.teamId,
          editionId,
          visible: playerVisibleInRoster(player),
          version: player.version,
        });
      }
      if (envelope.type === "ROSTER_UPSERT") {
        const set = rosterTeams.get(competitionId) ?? new Set<string>();
        set.add(player.teamId);
        rosterTeams.set(competitionId, set);
      }
    }
    for (const [competitionId, teamSet] of rosterTeams) {
      hooks.push({
        kind: "roster.updated",
        competitionId,
        editionId: competitionById.get(competitionId)?.editionId ?? envelope.editionId ?? null,
        teamIds: [...teamSet],
        sourceVersion: envelope.sourceVersion,
      });
    }
    if (deps.enqueuePrivacy) {
      await deps.enqueuePrivacy(hooks);
    } else {
      const db = getDb();
      for (const hook of hooks) {
        if (hook.kind === "player.erased") {
          await enqueueLeonessaPlayerErased(db, hook);
        } else if (hook.kind === "player.visibility_updated") {
          await enqueueLeonessaPlayerVisibilityUpdated(db, hook);
        } else {
          await enqueueLeonessaRosterUpdated(db, hook);
        }
      }
      await (deps.deliverOutbox ?? (() => deliverDueOutbox(10)))();
    }
  }

  return jsonS2SOk({
    ok: true,
    eventId: envelope.eventId,
    applied: action === "apply",
  });
}

export async function handleEcosystemEventsRequest(rawBody: Buffer, deps?: EcosystemEventDeps) {
  let json: unknown;
  try {
    json = JSON.parse(rawBody.toString("utf8") || "{}");
  } catch {
    throw new S2SError("INVALID_PAYLOAD");
  }
  const envelope = parseEcosystemEnvelope(json);
  return processEcosystemEvent(envelope, deps);
}
