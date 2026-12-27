export type PhaseKind = "group" | "knockout";
export type AccessPolicyDb = "group_free" | "knockout_paid";
export type AccessPolicyJson = "GROUP_FREE" | "KNOCKOUT_PAID";
export type MatchdayStatusDb = "draft" | "scheduled" | "active" | "closed" | "cancelled";
export type MatchdayStatusJson = "SCHEDULED" | "ACTIVE" | "CLOSED" | "CANCELLED";
export type WindowStatusDb = "draft" | "scheduled" | "open" | "closed" | "cancelled";
export type WindowStatusJson = "SCHEDULED" | "OPEN" | "CLOSED";

export function accessPolicyFromPhaseKind(kind: PhaseKind): AccessPolicyDb {
  return kind === "knockout" ? "knockout_paid" : "group_free";
}

export function accessPolicyToJson(policy: AccessPolicyDb): AccessPolicyJson {
  return policy === "knockout_paid" ? "KNOCKOUT_PAID" : "GROUP_FREE";
}

export function phaseKindMatchesPolicy(kind: PhaseKind, policy: AccessPolicyJson): boolean {
  return (
    (kind === "group" && policy === "GROUP_FREE") ||
    (kind === "knockout" && policy === "KNOCKOUT_PAID")
  );
}

export function matchdayStatusToJson(status: MatchdayStatusDb): MatchdayStatusJson | null {
  if (status === "draft") return null;
  if (status === "scheduled") return "SCHEDULED";
  if (status === "active") return "ACTIVE";
  if (status === "closed") return "CLOSED";
  return "CANCELLED";
}

export function windowStatusToJson(status: WindowStatusDb): WindowStatusJson | null {
  if (status === "cancelled" || status === "draft") return null;
  if (status === "open") return "OPEN";
  if (status === "closed") return "CLOSED";
  return "SCHEDULED";
}

export function allowedMatchdayTransitions(
  from: MatchdayStatusDb,
  to: MatchdayStatusDb,
  opts: { role: "admin" | "staff_citta" | "refertista"; anyWindowOpen: boolean; anyMatchLive: boolean },
): string | null {
  if (from === to) return null;
  if (to === "cancelled") return null;
  if (from === "draft" && to === "scheduled") return null;
  if (from === "scheduled" && to === "active") return null;
  if (from === "active" && to === "closed") {
    if (opts.anyMatchLive) return "Chiudi la giornata solo se nessuna partita è in diretta.";
    return null;
  }
  if (from === "scheduled" && to === "draft") {
    if (opts.anyWindowOpen) return "Non puoi tornare in bozza con una finestra aperta.";
    if (opts.anyMatchLive) return "Non puoi tornare in bozza con una partita in diretta.";
    return null;
  }
  if (from === "closed" && to === "active") {
    if (opts.role !== "admin") return "Solo un admin può riaprire una giornata chiusa.";
    return null;
  }
  if (from === "cancelled") return "Una giornata annullata non si riattiva: creane una nuova.";
  return `Transizione di stato non ammessa: ${from} → ${to}.`;
}

export type LcsPassDispatchAction = "upsert" | "cancel" | "skip";

export function lcsPassDispatchAction(input: {
  dispatchState: "never" | "dispatched";
  status: MatchdayStatusDb;
  editionId: string | null | undefined;
  sendableWindowCount: number;
}): LcsPassDispatchAction {
  const hasEdition = Boolean(input.editionId?.trim());
  const sendable =
    hasEdition &&
    input.sendableWindowCount > 0 &&
    input.status !== "draft" &&
    input.status !== "cancelled";
  if (sendable) return "upsert";
  if (input.dispatchState === "dispatched") return "cancel";
  return "skip";
}

export const SOURCE_VERSION_MAX = 2_147_483_647;

export function nextSourceVersion(current: number): number {
  const next = current + 1;
  if (next > SOURCE_VERSION_MAX) {
    throw new Error("sourceVersion ha raggiunto il massimo a 32 bit.");
  }
  return next;
}
