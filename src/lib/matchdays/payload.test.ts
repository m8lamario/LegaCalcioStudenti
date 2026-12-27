import { describe, expect, it } from "vitest";
import { LCS_PASS_MATCHDAY_BODY_MAX_BYTES } from "@/lib/s2s/hmac";
import {
  assertNoForbiddenPlayerFields,
  buildLcsPassMatchdayPayload,
  MatchdayPayloadError,
  MAX_LABEL_CHARS,
  MAX_WINDOWS,
  sendableWindows,
  type MatchdayWindowInput,
} from "./payload";
import { lcsPassDispatchAction } from "./policy";

function window(overrides: Partial<MatchdayWindowInput> = {}): MatchdayWindowInput {
  return {
    id: overrides.id ?? "11111111-1111-4111-8111-111111111111",
    venueId: "22222222-2222-4222-8222-222222222222",
    venueName: "Impianto",
    date: "2027-04-04",
    gateOpensAt: new Date("2027-04-04T14:00:00+02:00"),
    gateClosesAt: new Date("2027-04-04T19:30:00+02:00"),
    staffCheckInFrom: new Date("2027-04-04T13:30:00+02:00"),
    staffCheckInUntil: new Date("2027-04-04T20:00:00+02:00"),
    status: "scheduled",
    ...overrides,
  };
}

const base = {
  sourceVersion: 3,
  editionId: "edition-piattaforma",
  competitionId: "33333333-3333-4333-8333-333333333333",
  phaseId: "44444444-4444-4444-8444-444444444444",
  phaseKind: "group" as const,
  number: 3,
  label: "Giornata 3",
  accessPolicy: "group_free" as const,
  status: "scheduled" as const,
  windows: [window()],
};

describe("payload lcs-pass", () => {
  it("omits matches and players and keeps retry bytes stable", () => {
    const first = buildLcsPassMatchdayPayload(base);
    const second = buildLcsPassMatchdayPayload(base);
    expect(first.raw).toBe(second.raw);
    expect(first.payload).not.toHaveProperty("matches");
    expect(first.payload.windows[0]).not.toHaveProperty("matchId");
    expect(assertNoForbiddenPlayerFields(first.payload)).toEqual([]);
  });

  it("rejects more than 100 windows, 120-character labels and 64 KiB bodies", () => {
    expect(() =>
      buildLcsPassMatchdayPayload({
        ...base,
        windows: Array.from({ length: MAX_WINDOWS + 1 }, (_, index) =>
          window({ id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}` }),
        ),
      }),
    ).toThrow(MatchdayPayloadError);

    expect(() =>
      buildLcsPassMatchdayPayload({ ...base, label: "G".repeat(MAX_LABEL_CHARS + 1) }),
    ).toThrow(/120/);

    expect(() =>
      buildLcsPassMatchdayPayload({
        ...base,
        windows: [window({ venueName: "V".repeat(MAX_LABEL_CHARS + 1) })],
      }),
    ).toThrow(/impianto/);

    const huge = buildLcsPassMatchdayPayload({
      ...base,
      label: "G".repeat(MAX_LABEL_CHARS),
    });
    expect(Buffer.byteLength(huge.raw, "utf8")).toBeLessThanOrEqual(LCS_PASS_MATCHDAY_BODY_MAX_BYTES);
  });

  it("requires group+GROUP_FREE and knockout+KNOCKOUT_PAID", () => {
    expect(() =>
      buildLcsPassMatchdayPayload({ ...base, phaseKind: "knockout", accessPolicy: "group_free" }),
    ).toThrow(/coeren/);
    const knockout = buildLcsPassMatchdayPayload({
      ...base,
      phaseKind: "knockout",
      accessPolicy: "knockout_paid",
    });
    expect(knockout.payload.accessPolicy).toBe("KNOCKOUT_PAID");
  });

  it("sends CANCELLED with empty windows for already dispatched matchdays", () => {
    expect(
      lcsPassDispatchAction({
        dispatchState: "dispatched",
        status: "draft",
        editionId: "ed",
        sendableWindowCount: 0,
      }),
    ).toBe("cancel");
    const cancelled = buildLcsPassMatchdayPayload(
      { ...base, status: "CANCELLED_FORCE", windows: [window()] },
      { cancelled: true },
    );
    expect(cancelled.payload.status).toBe("CANCELLED");
    expect(cancelled.payload.windows).toEqual([]);
  });

  it("omits draft windows and cancels a dispatched matchday left without sendable windows", () => {
    const draft = window({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      status: "draft",
    });
    expect(sendableWindows([draft, window()])).toHaveLength(1);
    expect(() => buildLcsPassMatchdayPayload({ ...base, windows: [draft] })).toThrow(/senza finestre/);
    const mixed = buildLcsPassMatchdayPayload({ ...base, windows: [draft, window()] });
    expect(mixed.payload.windows).toHaveLength(1);
    expect(mixed.payload.windows[0]?.status).toBe("SCHEDULED");
    expect(
      lcsPassDispatchAction({
        dispatchState: "dispatched",
        status: "scheduled",
        editionId: "ed",
        sendableWindowCount: sendableWindows([draft]).length,
      }),
    ).toBe("cancel");
    const cancelled = buildLcsPassMatchdayPayload(
      { ...base, status: "CANCELLED_FORCE", windows: [draft] },
      { cancelled: true },
    );
    expect(cancelled.payload.status).toBe("CANCELLED");
    expect(cancelled.payload.windows).toEqual([]);
  });

  it("does not first-send drafts, missing editionId or empty windows", () => {
    expect(
      lcsPassDispatchAction({
        dispatchState: "never",
        status: "draft",
        editionId: "ed",
        sendableWindowCount: 1,
      }),
    ).toBe("skip");
    expect(
      lcsPassDispatchAction({
        dispatchState: "never",
        status: "scheduled",
        editionId: null,
        sendableWindowCount: 1,
      }),
    ).toBe("skip");
    expect(
      lcsPassDispatchAction({
        dispatchState: "never",
        status: "scheduled",
        editionId: "ed",
        sendableWindowCount: 0,
      }),
    ).toBe("skip");
  });

  it("allows morning and afternoon windows on the same venue and date", () => {
    const payload = buildLcsPassMatchdayPayload({
      ...base,
      windows: [
        window({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }),
        window({
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          gateOpensAt: new Date("2027-04-04T09:00:00+02:00"),
          gateClosesAt: new Date("2027-04-04T12:00:00+02:00"),
          staffCheckInFrom: new Date("2027-04-04T08:30:00+02:00"),
          staffCheckInUntil: new Date("2027-04-04T12:30:00+02:00"),
        }),
      ],
    });
    expect(payload.payload.windows).toHaveLength(2);
  });
});
