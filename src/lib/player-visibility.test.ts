import { afterEach, describe, expect, it } from "vitest";
import {
  assertNoSensitivePlayerPii,
  extractInitials,
  publicPlayerDto,
  resolveOperationalDisplayName,
  resolvePublicPlayerView,
  type PlayerVisibilityInput,
} from "./player-visibility";

const ORIGINAL_EVENTS = process.env.PIATTAFORMA_LCS_EVENTS_ENABLED;

function imported(overrides: Partial<PlayerVisibilityInput> = {}): PlayerVisibilityInput {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Giocatore",
    number: 10,
    firstName: "Mario",
    lastName: "Rossi",
    displayName: "Mario R.",
    importedAt: new Date("2026-12-01T00:00:00Z"),
    registrationId: "reg-1",
    registrationStatus: "APPROVED",
    userLifecycle: "ACTIVE",
    visibilityHold: false,
    consentFullSurname: true,
    consentPhoto: true,
    consentPublicProfile: true,
    consentStats: true,
    consentChannels: true,
    majorityState: "adult",
    photoBlobUrl: "https://blob.example.test/photo.jpg",
    version: 3,
    ...overrides,
  };
}

function prefsOn() {
  return { showPublicProfile: true, showStats: true, showPhoto: true };
}

describe("resolvePublicPlayerView", () => {
  afterEach(() => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = ORIGINAL_EVENTS;
  });

  it("masks legacy players regardless of publicationConsent and feature flags", () => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "true";
    const view = resolvePublicPlayerView(
      {
        id: "legacy",
        name: "Anna Bianchi",
        number: 7,
        importedAt: null,
        registrationId: null,
      },
      prefsOn(),
    );
    expect(view.isLegacy).toBe(true);
    expect(view.profileAllowed).toBe(false);
    expect(view.photoAllowed).toBe(false);
    expect(view.fullName).toBeNull();
    expect(view.photoUrl).toBeNull();
    expect(view.statsAllowed).toBe(true);
    expect(view.visibleInRoster).toBe(true);
    expect(view.displayLabel).toBe("#7 A. B.");
  });

  it("keeps legacy players in rankings with a masked label even without a number", () => {
    const view = resolvePublicPlayerView({
      id: "legacy-2",
      name: null,
      number: null,
    });
    expect(view.displayLabel).toBe("Giocatore");
    expect(view.statsAllowed).toBe(true);
  });

  it("hides imported players that are erased, revoked, on hold or not approved", () => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "true";
    const hidden = resolvePublicPlayerView(imported({ visibilityHold: true }), prefsOn());
    expect(hidden.visibleInRoster).toBe(false);
    expect(hidden.matchLabel).toBe("#10");
    expect(hidden.profileAllowed).toBe(false);
    expect(
      resolvePublicPlayerView(imported({ registrationStatus: "SUSPENDED" }), prefsOn()).visibleInRoster,
    ).toBe(false);
    expect(
      resolvePublicPlayerView(imported({ userLifecycle: "DISABLED" }), prefsOn()).visibleInRoster,
    ).toBe(false);
    expect(
      resolvePublicPlayerView(imported({ revokedAt: new Date() }), prefsOn()).visibleInRoster,
    ).toBe(false);
    expect(
      resolvePublicPlayerView(imported({ erasedAt: new Date() }), prefsOn()).visibleInRoster,
    ).toBe(false);
  });

  it("clamps every consent while majority review is pending", () => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "true";
    const view = resolvePublicPlayerView(
      imported({ majorityState: "majority_review_pending" }),
      prefsOn(),
    );
    expect(view.profileAllowed).toBe(false);
    expect(view.statsAllowed).toBe(false);
    expect(view.photoAllowed).toBe(false);
    expect(view.fullName).toBeNull();
    expect(view.displayLabel).toBe("#10 M. R.");
  });

  it("blocks imported profiles when PIATTAFORMA_LCS_EVENTS_ENABLED is off", () => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "false";
    const view = resolvePublicPlayerView(imported(), prefsOn());
    expect(view.profileAllowed).toBe(false);
    expect(view.photoAllowed).toBe(false);
    expect(view.statsAllowed).toBe(false);
    expect(view.displayLabel).toBe("#10 M. R.");
  });

  it("defaults player preferences to off when the account is not linked", () => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "true";
    const view = resolvePublicPlayerView(imported(), null);
    expect(view.profileAllowed).toBe(false);
    expect(view.statsAllowed).toBe(false);
    expect(view.photoAllowed).toBe(false);
    expect(view.fullName).toBeNull();
  });

  it("uses channelsAllowed only for photos, not for the public profile name", () => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "true";
    const view = resolvePublicPlayerView(imported({ consentChannels: false }), prefsOn());
    expect(view.profileAllowed).toBe(true);
    expect(view.fullName).toBe("Mario Rossi");
    expect(view.displayLabel).toBe("Mario Rossi");
    expect(view.photoAllowed).toBe(false);
    expect(view.photoUrl).toBeNull();
  });

  it("shows displayName when the profile is allowed but the full surname is not", () => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "true";
    const view = resolvePublicPlayerView(imported({ consentFullSurname: false, lastName: null }), prefsOn());
    expect(view.profileAllowed).toBe(true);
    expect(view.fullName).toBeNull();
    expect(view.displayLabel).toBe("Mario R.");
  });

  it("extracts initials from firstName and displayName without the full surname", () => {
    expect(extractInitials({ firstName: "Mario", displayName: "Mario R." })).toBe("M. R.");
  });

  it("does not leak raw names or platform ids on the public DTO", () => {
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "true";
    const dto = publicPlayerDto(resolvePublicPlayerView(imported(), prefsOn()));
    expect(assertNoSensitivePlayerPii(dto)).toEqual([]);
    expect(dto).not.toHaveProperty("externalUserId");
    expect(dto.fullName).toBe("Mario Rossi");
  });

  it("builds staff operational names independently of publicProfileAllowed", () => {
    expect(
      resolveOperationalDisplayName({
        firstName: "Mario",
        lastName: "Rossi",
        displayName: "Mario R.",
        consentFullSurname: false,
      }),
    ).toBe("Mario R.");
    expect(
      resolveOperationalDisplayName({
        firstName: "Mario",
        lastName: "Rossi",
        displayName: "Mario R.",
        consentFullSurname: true,
      }),
    ).toBe("Mario Rossi");
  });
});
