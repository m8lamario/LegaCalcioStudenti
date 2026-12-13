const ROME = "Europe/Rome";

export function romeDateKey(iso: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ROME,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export function romeTime(iso: string) {
  return new Intl.DateTimeFormat("it-IT", {
    timeZone: ROME,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

const WEEKDAYS = ["DOM", "LUN", "MAR", "MER", "GIO", "VEN", "SAB"];
const MONTHS = ["GEN", "FEB", "MAR", "APR", "MAG", "GIU", "LUG", "AGO", "SET", "OTT", "NOV", "DIC"];

/** «DOM 4 APR» da una data `YYYY-MM-DD`. */
export function shortDayLabel(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return `${WEEKDAYS[date.getUTCDay()]} ${day} ${MONTHS[month - 1]}`;
}

/** «domenica 4 aprile» da una data `YYYY-MM-DD`. */
export function longDayLabel(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12)).toLocaleDateString("it-IT", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

/** Etichetta scritta in admin, altrimenti «12 marzo 2027» dalla data ISO. */
export function postDateLabel(dateLabel: string, dateIso: string) {
  if (dateLabel) return dateLabel;
  const date = new Date(`${dateIso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return dateIso;
  return date.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
}

export type CalendarMatch = {
  id: string;
  kickoffAt: string | null;
  roundLabel: string | null;
  roundNumber: number | null;
  phaseId: string | null;
  phaseName: string | null;
};

export type CalendarDay<T extends CalendarMatch> = {
  key: string;
  dateKey: string | null;
  roundLabels: string[];
  firstTime: string | null;
  lastTime: string | null;
  phaseId: string | null;
  phaseName: string | null;
  startsPhase: boolean;
  matches: T[];
};

/** Raggruppa per sera (data di Roma); senza data, per giornata. In ordine di calendario. */
export function groupByDay<T extends CalendarMatch>(matches: T[]): CalendarDay<T>[] {
  const days = new Map<string, CalendarDay<T>>();

  const sorted = [...matches].sort((a, b) => {
    const aTime = a.kickoffAt ? Date.parse(a.kickoffAt) : Number.MAX_SAFE_INTEGER;
    const bTime = b.kickoffAt ? Date.parse(b.kickoffAt) : Number.MAX_SAFE_INTEGER;
    if (aTime !== bTime) return aTime - bTime;
    return (a.roundNumber ?? 0) - (b.roundNumber ?? 0);
  });

  for (const match of sorted) {
    const dateKey = match.kickoffAt ? romeDateKey(match.kickoffAt) : null;
    const key = dateKey ?? `round:${match.roundLabel ?? "da-definire"}`;
    const day = days.get(key) ?? {
      key,
      dateKey,
      roundLabels: [],
      firstTime: null,
      lastTime: null,
      phaseId: match.phaseId,
      phaseName: match.phaseName,
      startsPhase: false,
      matches: [],
    };
    day.matches.push(match);
    if (match.roundLabel && !day.roundLabels.includes(match.roundLabel)) {
      day.roundLabels.push(match.roundLabel);
    }
    if (match.kickoffAt) {
      const time = romeTime(match.kickoffAt);
      day.firstTime = day.firstTime ?? time;
      day.lastTime = time;
    }
    days.set(key, day);
  }

  const list = [...days.values()];
  let previousPhase: string | null | undefined;
  for (const day of list) {
    day.startsPhase = day.phaseId !== previousPhase && Boolean(day.phaseName);
    previousPhase = day.phaseId;
  }
  return list;
}
