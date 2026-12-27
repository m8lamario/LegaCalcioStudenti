import { describe, expect, it } from "vitest";
import { assignMatchThenEnqueue, type MatchAssignmentRecord } from "./assign";

type Store = {
  matches: Record<string, MatchAssignmentRecord>;
};

function cloneStore(store: Store): Store {
  return { matches: structuredClone(store.matches) };
}

async function runAssignment(input: {
  store: Store;
  enqueue: () => Promise<void>;
  matchdayId?: string;
}) {
  const snapshot = cloneStore(input.store);
  const working = cloneStore(input.store);
  try {
    await assignMatchThenEnqueue({
      readMatch: async (id) => working.matches[id] ?? null,
      writeAssignment: async (id, values) => {
        working.matches[id] = values;
      },
      enqueueOutbox: async () => input.enqueue(),
      assignment: {
        matchId: "m1",
        matchdayId: input.matchdayId ?? "day-1",
        windowId: null,
        venueId: "venue-1",
        phaseId: "phase-1",
        roundLabel: "Giornata 1",
        roundNumber: 1,
      },
    });
    input.store.matches = working.matches;
  } catch (error) {
    input.store.matches = snapshot.matches;
    throw error;
  }
}

describe("assegnazione atomica", () => {
  it("does not keep the match assigned if enqueue fails in the same transaction", async () => {
    const store: Store = {
      matches: {
        m1: {
          matchdayId: null,
          windowId: null,
          venueId: "venue-1",
          phaseId: null,
          roundLabel: null,
          roundNumber: null,
          version: 3,
        },
      },
    };

    await expect(
      runAssignment({
        store,
        enqueue: async () => {
          throw new Error("outbox");
        },
      }),
    ).rejects.toThrow("outbox");

    expect(store.matches.m1).toMatchObject({
      matchdayId: null,
      version: 3,
    });
  });

  it("commits the assignment and bumps version when enqueue succeeds", async () => {
    const store: Store = {
      matches: {
        m1: {
          matchdayId: null,
          windowId: null,
          venueId: "venue-1",
          phaseId: null,
          roundLabel: null,
          roundNumber: null,
          version: 3,
        },
      },
    };

    await runAssignment({ store, enqueue: async () => undefined });

    expect(store.matches.m1).toMatchObject({
      matchdayId: "day-1",
      phaseId: "phase-1",
      roundLabel: "Giornata 1",
      roundNumber: 1,
      version: 4,
    });
  });
});
