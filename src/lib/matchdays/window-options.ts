import { civilDateInputValue } from "./iso";

export type WindowOptionRow = {
  id: string;
  matchdayId: string;
  venueId: string;
  date: string | Date;
  status: string;
};

export type MatchdayOptionRow = {
  id: string;
  competitionId: string;
  number: number;
  label: string;
};

export function windowsForAssignment(input: {
  windows: WindowOptionRow[];
  matchdays: MatchdayOptionRow[];
  competitionId?: string | null;
}): WindowOptionRow[] {
  const days = input.competitionId
    ? input.matchdays.filter((day) => day.competitionId === input.competitionId)
    : input.matchdays;
  const dayIds = new Set(days.map((day) => day.id));
  return input.windows.filter((window) => window.status !== "cancelled" && dayIds.has(window.matchdayId));
}

export function windowAssignmentLabel(input: {
  date: string | Date;
  venueName?: string | null;
  matchdayLabel?: string | null;
  matchdayNumber?: number | null;
  competitionName?: string | null;
}): string {
  const parts: string[] = [];
  if (input.competitionName) parts.push(input.competitionName);
  if (input.matchdayLabel && input.matchdayNumber != null) {
    parts.push(`${input.matchdayLabel} (#${input.matchdayNumber})`);
  } else if (input.matchdayLabel) {
    parts.push(input.matchdayLabel);
  }
  if (input.venueName) parts.push(input.venueName);
  parts.push(civilDateInputValue(input.date));
  return parts.join(" · ");
}
