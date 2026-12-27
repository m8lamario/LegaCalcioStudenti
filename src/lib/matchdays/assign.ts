export type MatchAssignmentRecord = {
  matchdayId: string | null;
  windowId: string | null;
  venueId: string | null;
  phaseId: string | null;
  roundLabel: string | null;
  roundNumber: number | null;
  version: number;
};

export type MatchAssignmentInput = {
  matchId: string;
  matchdayId: string;
  windowId: string | null;
  venueId: string | null;
  phaseId: string;
  roundLabel: string;
  roundNumber: number;
};

/** Write then enqueue on the same handle. Wrap in a DB transaction so a failed enqueue rolls back the assignment. */
export async function assignMatchThenEnqueue(input: {
  readMatch: (id: string) => Promise<{ version: number } | null>;
  writeAssignment: (id: string, values: MatchAssignmentRecord) => Promise<void>;
  enqueueOutbox: (matchdayId: string, extraMatchIds: string[]) => Promise<void>;
  assignment: MatchAssignmentInput;
}) {
  const current = await input.readMatch(input.assignment.matchId);
  if (!current) throw new Error("Partita non trovata.");
  await input.writeAssignment(input.assignment.matchId, {
    matchdayId: input.assignment.matchdayId,
    windowId: input.assignment.windowId,
    venueId: input.assignment.venueId,
    phaseId: input.assignment.phaseId,
    roundLabel: input.assignment.roundLabel,
    roundNumber: input.assignment.roundNumber,
    version: current.version + 1,
  });
  await input.enqueueOutbox(input.assignment.matchdayId, [input.assignment.matchId]);
}
