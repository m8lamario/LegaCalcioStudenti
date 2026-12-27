import { describe, expect, it } from "vitest";
import { allowedMatchdayTransitions, accessPolicyFromPhaseKind } from "./policy";

describe("policy giornate", () => {
  it("derives access policy from phase kind", () => {
    expect(accessPolicyFromPhaseKind("group")).toBe("group_free");
    expect(accessPolicyFromPhaseKind("knockout")).toBe("knockout_paid");
  });

  it("blocks closing while a match is live and reopening unless admin", () => {
    expect(
      allowedMatchdayTransitions("active", "closed", {
        role: "staff_citta",
        anyWindowOpen: false,
        anyMatchLive: true,
      }),
    ).toMatch(/diretta/);
    expect(
      allowedMatchdayTransitions("closed", "active", {
        role: "staff_citta",
        anyWindowOpen: false,
        anyMatchLive: false,
      }),
    ).toMatch(/admin/);
    expect(
      allowedMatchdayTransitions("closed", "active", {
        role: "admin",
        anyWindowOpen: false,
        anyMatchLive: false,
      }),
    ).toBeNull();
  });
});
