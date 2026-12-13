import { describe, expect, it } from "vitest";
import { formatPassCode, generatePassCode, isPassCodeShape, normalizePassCode } from "./code";
import {
  breakEvenEntries,
  entryVerdict,
  formatEuro,
  holderPriceCents,
  offerState,
  parseEuroToCents,
} from "./pricing";

describe("pass code", () => {
  it("generates 16 unambiguous characters", () => {
    const code = generatePassCode();
    expect(isPassCodeShape(code)).toBe(true);
    expect(code).not.toMatch(/[ILOU]/);
  });

  it("normalizes what staff type at the gate", () => {
    const code = generatePassCode();
    expect(normalizePassCode(formatPassCode(code).toLowerCase())).toBe(code);
    expect(normalizePassCode("k7qf-9xmd o1il")).toBe("K7QF9XMD0111");
  });
});

describe("pricing", () => {
  it("formats euros the Italian way", () => {
    expect(formatEuro(200)).toBe("2 €");
    expect(formatEuro(250)).toBe("2,50 €");
    expect(parseEuroToCents("2,50")).toBe(250);
    expect(parseEuroToCents("8")).toBe(800);
    expect(parseEuroToCents("")).toBeNull();
    expect(parseEuroToCents("-1")).toBeNull();
  });

  it("finds the entry count where the pass pays off", () => {
    const leonessa = [200, 200, 200, 200, 200, 200, 200];
    expect(breakEvenEntries(leonessa, 800)).toBe(4);
    expect(breakEvenEntries(leonessa, 900)).toBe(5);
    expect(breakEvenEntries([200, 200], 800)).toBeNull();
    expect(breakEvenEntries([], 800)).toBeNull();
    expect(breakEvenEntries([300, 200], 400)).toBe(2);
  });

  it("caps the holder price after the group stage", () => {
    expect(holderPriceCents(500, 300)).toBe(300);
    expect(holderPriceCents(300, 300)).toBe(300);
    expect(holderPriceCents(200, 300)).toBe(200);
    expect(holderPriceCents(400, null)).toBe(400);
  });

  it("tells the steward what to do tonight", () => {
    expect(entryVerdict({ status: null, day: null, capCents: null })).toEqual({
      kind: "invalid",
      reason: "unknown",
    });
    expect(
      entryVerdict({ status: "revoked", day: { phase: "gironi", priceCents: 200 }, capCents: 300 }),
    ).toEqual({ kind: "invalid", reason: "revoked" });
    expect(entryVerdict({ status: "active", day: null, capCents: 300 })).toEqual({ kind: "no-day" });
    expect(
      entryVerdict({ status: "active", day: { phase: "gironi", priceCents: 200 }, capCents: 300 }),
    ).toEqual({ kind: "included" });
    expect(
      entryVerdict({ status: "active", day: { phase: "finale", priceCents: 500 }, capCents: 300 }),
    ).toEqual({ kind: "pay", amountCents: 300, listCents: 500 });
  });

  it("closes the sale after the last day", () => {
    expect(offerState(null, "2027-04-20")).toBe("none");
    expect(offerState({ active: false, saleEndsOn: null }, "2027-04-20")).toBe("closed");
    expect(offerState({ active: true, saleEndsOn: "2027-04-25" }, "2027-04-25")).toBe("selling");
    expect(offerState({ active: true, saleEndsOn: "2027-04-25" }, "2027-04-26")).toBe("closed");
  });
});
