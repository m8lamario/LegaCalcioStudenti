export const ROME_TIMEZONE = "Europe/Rome";

const DATETIME_LOCAL = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/;
const ROME_OFFSETS = ["+02:00", "+01:00"] as const;

function part(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string {
  return parts.find((item) => item.type === type)?.value ?? "";
}

export function formatIsoOffset(date: Date, timeZone = ROME_TIMEZONE): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset",
  }).formatToParts(date);
  const rawOffset = part(parts, "timeZoneName").replace("GMT", "") || "+00:00";
  const offset =
    rawOffset === "Z"
      ? "+00:00"
      : /^[+-]\d{2}$/.test(rawOffset)
        ? `${rawOffset}:00`
        : rawOffset;
  return `${part(parts, "year")}-${part(parts, "month")}-${part(parts, "day")}T${part(parts, "hour")}:${part(parts, "minute")}:${part(parts, "second")}${offset}`;
}

export function civilDateInZone(date: Date, timeZone = ROME_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function normalizeDatetimeLocal(value: string): string | null {
  const match = DATETIME_LOCAL.exec(value.trim());
  if (!match) return null;
  return `${match[1]}T${match[2]}:${match[3] ?? "00"}`;
}

/** Interprets a datetime-local value as civil time in Europe/Rome (DST-aware). */
export function parseRomeDateTime(value: string): Date {
  const civil = normalizeDatetimeLocal(value);
  if (!civil) {
    throw new Error("Orario non valido. Usa data e ora civile Europe/Rome.");
  }
  for (const offset of ROME_OFFSETS) {
    const candidate = new Date(`${civil}${offset}`);
    if (Number.isNaN(candidate.getTime())) continue;
    if (formatIsoOffset(candidate) === `${civil}${offset}`) {
      return candidate;
    }
  }
  throw new Error("Questo orario non esiste in Europe/Rome (passaggio all'ora legale).");
}

/** Formats an instant as a datetime-local value in Europe/Rome. */
export function toDatetimeLocalRome(date: Date): string {
  return formatIsoOffset(date).slice(0, 16);
}

export function civilDateInputValue(value: string | Date): string {
  if (typeof value === "string") return value.slice(0, 10);
  return civilDateInZone(value);
}
