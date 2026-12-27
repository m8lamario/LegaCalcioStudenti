import { describe, expect, it } from "vitest";
import {
  canAssignMatchToMatchday,
  canManageIntegrations,
  canManageMatchdays,
  canManageMatches,
  canRunGlobalIntegrationActions,
  canViewIntegrations,
} from "./access";

describe("permessi giornate e integrazioni", () => {
  const admin = { role: "admin" as const, cityIds: [] };
  const staff = { role: "staff_citta" as const, cityIds: ["city-a"] };
  const ref = { role: "refertista" as const, cityIds: ["city-a"] };

  it("lets staff manage matchdays of assigned cities only", () => {
    expect(canManageMatchdays(admin, "city-b")).toBe(true);
    expect(canManageMatchdays(staff, "city-a")).toBe(true);
    expect(canManageMatchdays(staff, "city-b")).toBe(false);
    expect(canManageMatchdays(ref, "city-a")).toBe(false);
    expect(canManageMatchdays(staff, null)).toBe(false);
  });

  it("lets referees assign matches of their city but not create matchdays", () => {
    expect(canAssignMatchToMatchday(ref, "city-a")).toBe(true);
    expect(canManageMatches(ref, "city-a")).toBe(true);
    expect(canManageMatchdays(ref, "city-a")).toBe(false);
  });

  it("hides integrations from referees", () => {
    expect(canManageIntegrations(admin, null)).toBe(true);
    expect(canManageIntegrations(staff, "city-a")).toBe(true);
    expect(canManageIntegrations(staff, "city-b")).toBe(false);
    expect(canManageIntegrations(ref, "city-a")).toBe(false);
    expect(canViewIntegrations(admin)).toBe(true);
    expect(canViewIntegrations(staff)).toBe(true);
    expect(canViewIntegrations(ref)).toBe(false);
  });

  it("reserves global integration retry and backlog for admin", () => {
    expect(canRunGlobalIntegrationActions(admin)).toBe(true);
    expect(canRunGlobalIntegrationActions(staff)).toBe(false);
    expect(canRunGlobalIntegrationActions(ref)).toBe(false);
  });
});
