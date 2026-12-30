import { describe, expect, it } from "vitest";
import { resolveOperationalDisplayName, resolvePublicPlayerView } from "@/lib/player-visibility";
import {
  evaluateLiveCommandGuards,
  hashLiveCommandBody,
  leonessaLiveCommandClientId,
} from "./live-commands";
import { maskPublicLiveEvent, toFantasyEvent, toFantasyRosterItem, toPublicRosterItem, toStaffOperationalRosterItem } from "./roster";
import { handleLeonessaLiveCommands } from "./live-commands";
import { GET as getOutboxRetry } from "@/app/api/jobs/outbox-retry/route";
import { authorizeCronRequest } from "@/lib/jobs/outbox-retry";

const player = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Giocatore",
  number: 10,
  position: "Attaccante",
  firstName: "Mario",
  lastName: "Rossi",
  displayName: "Mario R.",
  importedAt: new Date(),
  registrationId: "reg-1",
  registrationStatus: "APPROVED",
  userLifecycle: "ACTIVE",
  visibilityHold: false,
  consentFullSurname: true,
  consentPhoto: false,
  consentPublicProfile: false,
  consentStats: false,
  consentChannels: false,
  majorityState: "adult" as const,
  photoBlobUrl: "https://blob.example.test/p.jpg",
  version: 4,
  updatedAt: new Date("2026-12-30T11:00:00.000Z"),
};

describe("leonessa S2S shapes", () => {
  it("builds a public roster item with displayLabel and no raw PII keys", () => {
    const view = resolvePublicPlayerView(player, { showPublicProfile: true, showStats: true, showPhoto: true });
    const item = toPublicRosterItem(
      {
        player: player as never,
        team: { id: "team-1", name: "Liceo A" } as never,
        school: { name: "Istituto A" } as never,
        competition: { id: "cup-1" } as never,
      },
      view,
    );
    expect(item.fullName).toBeNull();
    expect(item.displayLabel).toBe("#10 M. R.");
    expect(item.visibility.profileAllowed).toBe(false);
    expect(JSON.stringify(item)).not.toContain("externalUserId");
    expect(JSON.stringify(item)).not.toContain("Mario Rossi");
  });

  it("staff live uses Nome C. even without publicProfileAllowed, and full surname independently", () => {
    const masked = resolveOperationalDisplayName({ ...player, consentFullSurname: false });
    expect(masked).toBe("Mario R.");
    const full = resolveOperationalDisplayName({ ...player, consentFullSurname: true });
    expect(full).toBe("Mario Rossi");
    const item = toStaffOperationalRosterItem({
      player: player as never,
      team: { id: "team-1", name: "Liceo A" } as never,
      school: null,
      competition: { id: "c" } as never,
    });
    expect(item.displayName).toBe("Mario Rossi");
    expect(item).not.toHaveProperty("photoUrl");
    expect(item).not.toHaveProperty("externalUserId");
  });

  it("fantasy roster and events expose opaque ids without names or photos", () => {
    const roster = toFantasyRosterItem({
      player: player as never,
      team: { id: "team-1", name: "Liceo A" } as never,
      school: null,
      competition: { id: "c" } as never,
    });
    expect(roster).toEqual({
      playerId: player.id,
      teamId: "team-1",
      jerseyNumber: 10,
      position: "Attaccante",
      version: 4,
      updatedAt: player.updatedAt.toISOString(),
    });
    const event = toFantasyEvent({
      id: "evt",
      type: "goal",
      minute: 12,
      teamId: "team-1",
      playerId: player.id,
      assistPlayerId: null,
      playerOutId: null,
      goalKind: "regular",
      shootout: false,
      deletedAt: null,
    } as never);
    expect(event.playerId).toBe(player.id);
    expect(JSON.stringify(event)).not.toContain("Mario");
    expect(JSON.stringify(event)).not.toContain("photo");
  });

  it("masks playerId on public live events when statsAllowed is false", () => {
    const view = resolvePublicPlayerView(player, null);
    expect(view.statsAllowed).toBe(false);
    const masked = maskPublicLiveEvent({
      event: {
        id: "e1",
        type: "goal",
        minute: 9,
        teamId: "team-1",
        playerId: player.id,
        assistPlayerId: player.id,
        playerOutId: null,
        goalKind: "regular",
        shootout: false,
        shirtNumber: 10,
        deletedAt: null,
      } as never,
      views: new Map([[player.id, view]]),
      rosterS2SEnabled: true,
    });
    expect(masked).toMatchObject({
      playerId: null,
      assistPlayerId: null,
      displayLabel: "#10 M. R.",
    });
  });

  it("keeps live command client ids at 68 chars and detects hash conflicts", () => {
    const id = leonessaLiveCommandClientId("11111111-1111-4111-8111-111111111111", "mutation-1");
    expect(id.startsWith("lns:")).toBe(true);
    expect(id).toHaveLength(68);
    expect(hashLiveCommandBody({ a: 1 })).not.toBe(hashLiveCommandBody({ a: 2 }));
  });

  it("returns VERSION_CONFLICT and MATCH_LOCKED", () => {
    expect(
      evaluateLiveCommandGuards({
        expectedVersion: 3,
        matchVersion: 4,
        kind: "event.add",
        matchdayStatus: "active",
        userRole: "refertista",
      }),
    ).toBe("VERSION_CONFLICT");
    expect(
      evaluateLiveCommandGuards({
        expectedVersion: 4,
        matchVersion: 4,
        kind: "event.add",
        matchdayStatus: "closed",
        userRole: "refertista",
      }),
    ).toBe("MATCH_LOCKED");
    expect(
      evaluateLiveCommandGuards({
        expectedVersion: 4,
        matchVersion: 4,
        kind: "clock.reopen",
        matchdayStatus: "closed",
        userRole: "admin",
      }),
    ).toBeNull();
  });
});

describe("cron outbox-retry", () => {
  it("rejects missing CRON_SECRET bearer", async () => {
    const previous = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "cron-test-secret";
    expect(authorizeCronRequest(new Request("http://localhost/api/jobs/outbox-retry"))).toBe(false);
    const response = await getOutboxRetry(new Request("http://localhost/api/jobs/outbox-retry"));
    expect(response.status).toBe(401);
    process.env.CRON_SECRET = previous;
  });

  it("returns 503 when the retry flag is off", async () => {
    const previousSecret = process.env.CRON_SECRET;
    const previousFlag = process.env.OUTBOX_RETRY_CRON_ENABLED;
    process.env.CRON_SECRET = "cron-test-secret";
    process.env.OUTBOX_RETRY_CRON_ENABLED = "false";
    const response = await getOutboxRetry(
      new Request("http://localhost/api/jobs/outbox-retry", {
        headers: { authorization: "Bearer cron-test-secret" },
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: "INTEGRATION_DISABLED" } });
    process.env.CRON_SECRET = previousSecret;
    process.env.OUTBOX_RETRY_CRON_ENABLED = previousFlag;
  });
});

describe("live commands flag", () => {
  it("stays disabled without a valid integration", async () => {
    const response = await handleLeonessaLiveCommands(
      new Request("http://localhost/api/v1/live/commands", { method: "POST", body: "{}" }),
    );
    expect([401, 503]).toContain(response.status);
  });
});

