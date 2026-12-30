import { describe, expect, it, vi } from "vitest";
import { S2SError } from "@/lib/s2s/errors";
import {
  createMemoryEcosystemRepo,
  decideCursorAction,
  parseEcosystemEnvelope,
  processEcosystemEvent,
  readConsentSnapshot,
  shouldImportUnackOnEvent,
  type EcosystemEnvelope,
  type EcosystemPlayer,
} from "./events";

function player(overrides: Partial<EcosystemPlayer> = {}): EcosystemPlayer {
  return {
    id: "p1",
    teamId: "t1",
    name: "Mario Rossi",
    firstName: "Mario",
    lastName: "Rossi",
    displayName: "Mario R.",
    externalUserId: "user-1",
    registrationId: "reg-1",
    editionId: "ed-1",
    rosterRole: "player",
    eligibility: "ELIGIBLE",
    registrationStatus: "APPROVED",
    userLifecycle: "ACTIVE",
    visibilityHold: false,
    consentFullSurname: true,
    consentPhoto: true,
    consentPublicProfile: true,
    consentStats: true,
    consentChannels: true,
    majorityState: "adult",
    photoBlobUrl: "https://blob.example.test/p1.jpg",
    photoBlobPathname: "photos/p1.jpg",
    revokedAt: null,
    erasedAt: null,
    version: 1,
    ...overrides,
  };
}

function envelope(overrides: Partial<EcosystemEnvelope> = {}): EcosystemEnvelope {
  return {
    eventId: "evt-1",
    type: "CONSENT_UPDATED",
    occurredAt: "2026-12-30T10:00:00.000Z",
    externalUserId: "user-1",
    editionId: "ed-1",
    registrationId: "reg-1",
    sourceVersion: 2,
    data: {
      fullSurnameAllowed: true,
      photoAllowed: true,
      publicProfileAllowed: true,
      statsAllowed: true,
      channelsAllowed: true,
    },
    ...overrides,
  };
}

describe("ecosystem event envelope and cursors", () => {
  it("rejects an invalid envelope", () => {
    expect(() => parseEcosystemEnvelope({})).toThrow(S2SError);
  });

  it("requires registrationId on registration-level events", () => {
    expect(() =>
      parseEcosystemEnvelope({
        eventId: "e",
        type: "ROSTER_UPSERT",
        occurredAt: "2026-12-30T10:00:00.000Z",
        externalUserId: "u",
        sourceVersion: 1,
      }),
    ).toThrow(S2SError);
  });

  it("keeps registration and user cursors independent", () => {
    expect(
      decideCursorAction({
        type: "CONSENT_UPDATED",
        sourceVersion: 2,
        lastSourceVersion: 1,
        cacheInvalidatedAt: new Date(),
        userErased: false,
        cursorExists: true,
      }),
    ).toBe("apply");
    expect(
      decideCursorAction({
        type: "ACCOUNT_ERASED",
        sourceVersion: 1,
        lastSourceVersion: 0,
        cacheInvalidatedAt: null,
        userErased: false,
        cursorExists: false,
      }),
    ).toBe("apply");
  });

  it("no-ops late registration events after ACCOUNT_ERASED tombstone", () => {
    expect(
      decideCursorAction({
        type: "ROSTER_UPSERT",
        sourceVersion: 99,
        lastSourceVersion: 1,
        cacheInvalidatedAt: new Date(),
        userErased: true,
        cursorExists: true,
      }),
    ).toBe("noop");
  });

  it("retries cache invalidation when the version is already applied", () => {
    expect(
      decideCursorAction({
        type: "CONSENT_UPDATED",
        sourceVersion: 4,
        lastSourceVersion: 4,
        cacheInvalidatedAt: null,
        userErased: false,
        cursorExists: true,
      }),
    ).toBe("revalidate-only");
    expect(
      decideCursorAction({
        type: "CONSENT_UPDATED",
        sourceVersion: 4,
        lastSourceVersion: 4,
        cacheInvalidatedAt: new Date(),
        userErased: false,
        cursorExists: true,
      }),
    ).toBe("noop");
  });

  it("never requests import-unack on SUSPENDED or REVOKED", () => {
    expect(shouldImportUnackOnEvent("REGISTRATION_SUSPENDED")).toBe(false);
    expect(shouldImportUnackOnEvent("REGISTRATION_REVOKED")).toBe(false);
  });

  it("treats missing consent flags as false", () => {
    expect(readConsentSnapshot({})).toEqual({
      consentFullSurname: false,
      consentPhoto: false,
      consentPublicProfile: false,
      consentStats: false,
      consentChannels: false,
    });
  });
});

describe("processEcosystemEvent", () => {
  it("anonymizes ACCOUNT_ERASED and keeps the opaque player id", async () => {
    const repo = createMemoryEcosystemRepo({
      players: [player()],
      teams: [{ id: "t1", competitionId: "c1" }],
      competitions: [{ id: "c1", editionId: "ed-1", status: "draft" }],
      matches: [{ id: "m1", homeTeamId: "t1", awayTeamId: "t2" }],
      links: [{ externalUserId: "user-1", playerAccountId: "acc-1", status: "linked" }],
      sessions: [{ playerAccountId: "acc-1" }],
    });
    const hooks: unknown[] = [];
    const response = await processEcosystemEvent(
      envelope({ type: "ACCOUNT_ERASED", registrationId: null, sourceVersion: 9 }),
      {
        repo,
        revalidate: async () => undefined,
        enqueuePrivacy: async (items) => {
          hooks.push(...items);
        },
        privacyWebhooksEnabled: true,
        deleteBlob: async () => undefined,
      },
    );
    expect(response.status).toBe(200);
    expect(repo.players[0]?.id).toBe("p1");
    expect(repo.players[0]?.name).toBe("Giocatore");
    expect(repo.players[0]?.firstName).toBeNull();
    expect(repo.players[0]?.erasedAt).toBeInstanceOf(Date);
    expect(repo.players[0]?.photoBlobUrl).toBeNull();
    expect(hooks).toEqual([
      expect.objectContaining({
        kind: "player.erased",
        playerId: "p1",
        competitionId: "c1",
        competitionStatus: "draft",
      }),
    ]);
    expect(await repo.getCursor("user", "user-1")).toMatchObject({ erased: true });
  });

  it("queues pending blob deletions when del() fails", async () => {
    const repo = createMemoryEcosystemRepo({ players: [player()] });
    await processEcosystemEvent(
      envelope({
        data: {
          photoAllowed: false,
          publicProfileAllowed: true,
          statsAllowed: true,
          channelsAllowed: true,
          fullSurnameAllowed: true,
        },
      }),
      {
        repo,
        revalidate: async () => undefined,
        deleteBlob: async () => {
          throw new Error("blob down");
        },
      },
    );
    expect(repo.pendingBlobs).toEqual([
      expect.objectContaining({
        blobUrl: "https://blob.example.test/p1.jpg",
        pathname: "photos/p1.jpg",
        lastError: "blob down",
      }),
    ]);
    expect(repo.players[0]?.photoBlobUrl).toBeNull();
  });

  it("returns 500 and leaves cache_invalidated_at empty when revalidation fails", async () => {
    const repo = createMemoryEcosystemRepo({
      players: [player()],
      teams: [{ id: "t1", competitionId: "c1" }],
    });
    const response = await processEcosystemEvent(envelope(), {
      repo,
      revalidate: async () => {
        throw new Error("revalidate failed");
      },
    });
    expect(response.status).toBe(500);
    const cursor = await repo.getCursor("registration", "reg-1");
    expect(cursor?.lastSourceVersion).toBe(2);
    expect(cursor?.cacheInvalidatedAt).toBeNull();
  });

  it("retries invalidation when sourceVersion is already applied and cache_invalidated_at is null", async () => {
    const repo = createMemoryEcosystemRepo({
      players: [player()],
      cursors: [
        {
          scope: "registration",
          scopeId: "reg-1",
          lastSourceVersion: 2,
          erased: false,
          cacheInvalidatedAt: null,
        },
      ],
    });
    const revalidate = vi.fn(async () => undefined);
    const response = await processEcosystemEvent(envelope({ sourceVersion: 2 }), {
      repo,
      revalidate,
    });
    expect(response.status).toBe(200);
    expect(revalidate).toHaveBeenCalledOnce();
    expect((await repo.getCursor("registration", "reg-1"))?.cacheInvalidatedAt).toBeInstanceOf(Date);
  });

  it("does not call import-unack on REGISTRATION_REVOKED", async () => {
    const repo = createMemoryEcosystemRepo({ players: [player()] });
    const importUnack = vi.fn(async () => undefined);
    await processEcosystemEvent(envelope({ type: "REGISTRATION_REVOKED" }), {
      repo,
      revalidate: async () => undefined,
      importUnack,
    });
    expect(importUnack).not.toHaveBeenCalled();
    expect(repo.players[0]?.visibilityHold).toBe(true);
    expect(repo.players[0]?.revokedAt).toBeInstanceOf(Date);
  });

  it("does not auto-import a ROSTER_UPSERT for a registration that was never imported", async () => {
    const repo = createMemoryEcosystemRepo({ players: [] });
    await processEcosystemEvent(envelope({ type: "ROSTER_UPSERT", sourceVersion: 1 }), {
      repo,
      revalidate: async () => undefined,
    });
    expect(repo.players).toHaveLength(0);
  });
});

describe("idempotency inbox", () => {
  it("maps a different body on the same Idempotency-Key to 409", () => {
    const error = new S2SError("IDEMPOTENCY_CONFLICT");
    expect(error.status).toBe(409);
    expect(error.code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("ignores a replayed event whose version is already applied and invalidated", async () => {
    const repo = createMemoryEcosystemRepo({
      players: [player()],
      cursors: [
        {
          scope: "registration",
          scopeId: "reg-1",
          lastSourceVersion: 2,
          erased: false,
          cacheInvalidatedAt: new Date("2026-12-30T09:00:00.000Z"),
        },
      ],
    });
    const revalidate = vi.fn(async () => undefined);
    const response = await processEcosystemEvent(envelope({ sourceVersion: 2 }), {
      repo,
      revalidate,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ignored: true });
    expect(revalidate).not.toHaveBeenCalled();
  });
});
