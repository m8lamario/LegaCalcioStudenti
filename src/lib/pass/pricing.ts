export const TICKET_PHASES = ["gironi", "playoff", "ottavi", "quarti", "semi", "finale"] as const;

export type TicketPhase = (typeof TICKET_PHASES)[number];

export const TICKET_PHASE_LABELS: Record<TicketPhase, string> = {
  gironi: "Gironi",
  playoff: "Play-off",
  ottavi: "Ottavi",
  quarti: "Quarti",
  semi: "Semifinali",
  finale: "Finale",
};

export type PassStatus = "pending" | "active" | "revoked" | "refunded";

export function formatEuro(cents: number) {
  const euros = cents / 100;
  const text = Number.isInteger(euros)
    ? String(euros)
    : euros.toFixed(2).replace(".", ",");
  return `${text} €`;
}

/** Numero senza simbolo, per i prezzi grandi dove «euro» sta in sopracciglio. */
export function formatEuroAmount(cents: number) {
  return formatEuro(cents).replace(" €", "");
}

export function parseEuroToCents(input: string) {
  const cleaned = input.trim().replace("€", "").replace(/\s/g, "").replace(",", ".");
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

/**
 * Smallest number of group-stage entries whose cash price reaches the pass price.
 * Uses the cheapest nights first, so the claim holds whichever nights a fan picks.
 */
export function breakEvenEntries(groupDayPricesCents: number[], passPriceCents: number) {
  if (passPriceCents <= 0 || groupDayPricesCents.length === 0) return null;
  const sorted = [...groupDayPricesCents].filter((price) => price > 0).sort((a, b) => a - b);
  let total = 0;
  for (const [index, price] of sorted.entries()) {
    total += price;
    if (total >= passPriceCents) return index + 1;
  }
  return null;
}

/** Prezzo per il titolare in una giornata fuori dai gironi. */
export function holderPriceCents(listCents: number, capCents: number | null) {
  if (capCents == null) return listCents;
  return Math.min(listCents, capCents);
}

export type EntryDay = { phase: TicketPhase; priceCents: number };

export type EntryVerdict =
  | { kind: "included" }
  | { kind: "pay"; amountCents: number; listCents: number }
  | { kind: "no-day" }
  | { kind: "invalid"; reason: "unknown" | "pending" | "revoked" | "refunded" | "other-city" };

export function entryVerdict({
  status,
  day,
  capCents,
}: {
  status: PassStatus | null;
  day: EntryDay | null;
  capCents: number | null;
}): EntryVerdict {
  if (!status) return { kind: "invalid", reason: "unknown" };
  if (status !== "active") return { kind: "invalid", reason: status };
  if (!day) return { kind: "no-day" };
  if (day.phase === "gironi") return { kind: "included" };
  return {
    kind: "pay",
    amountCents: holderPriceCents(day.priceCents, capCents),
    listCents: day.priceCents,
  };
}

export type OfferState = "selling" | "closed" | "none";

export function offerState(
  offer: { active: boolean; saleEndsOn: string | null } | null,
  todayIso: string,
): OfferState {
  if (!offer) return "none";
  if (!offer.active) return "closed";
  if (offer.saleEndsOn && offer.saleEndsOn < todayIso) return "closed";
  return "selling";
}
