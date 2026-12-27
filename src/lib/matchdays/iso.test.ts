import { describe, expect, it } from "vitest";
import { formatIsoOffset, parseRomeDateTime, toDatetimeLocalRome } from "./iso";

describe("orari Europe/Rome", () => {
  it("interprets a summer datetime-local as CEST, not as the host timezone", () => {
    const instant = parseRomeDateTime("2026-07-15T16:30");
    expect(instant.toISOString()).toBe("2026-07-15T14:30:00.000Z");
    expect(formatIsoOffset(instant)).toBe("2026-07-15T16:30:00+02:00");
    expect(toDatetimeLocalRome(instant)).toBe("2026-07-15T16:30");
  });

  it("interprets a winter datetime-local as CET, not as the host timezone", () => {
    const instant = parseRomeDateTime("2026-01-15T16:30");
    expect(instant.toISOString()).toBe("2026-01-15T15:30:00.000Z");
    expect(formatIsoOffset(instant)).toBe("2026-01-15T16:30:00+01:00");
    expect(toDatetimeLocalRome(instant)).toBe("2026-01-15T16:30");
  });
});
