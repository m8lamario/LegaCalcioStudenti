import { and, asc, eq, inArray, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { competitions, integrationOutbox, matchdays, matches } from "@/db/schema";
import { isLcsPassSyncEnabled, isLeonessaPrivacyWebhooksEnabled, isLeonessaWebhooksEnabled } from "./flags";

export type OutboxTarget = "lcs_pass" | "leonessa_app";
export type OutboxStatus =
  | "pending"
  | "sending"
  | "sent"
  | "failed"
  | "dead"
  | "skipped_disabled"
  | "superseded";

export type OutboxInsert = {
  id?: string;
  target: OutboxTarget;
  kind: string;
  aggregateType: string;
  aggregateId: string;
  sourceVersion: number | null;
  idempotencyKey: string;
  payload: string;
};

const BACKOFF_MS = [0, 30_000, 120_000, 600_000, 1_800_000];
export const OUTBOX_MAX_ATTEMPTS = 8;

export function backoffMs(attempts: number): number {
  return BACKOFF_MS[Math.min(attempts, BACKOFF_MS.length - 1)] ?? BACKOFF_MS[BACKOFF_MS.length - 1];
}

export function initialOutboxStatus(target: OutboxTarget, kind?: string): OutboxStatus {
  if (target === "lcs_pass") {
    return isLcsPassSyncEnabled() ? "pending" : "skipped_disabled";
  }
  if (kind && PRIVACY_OUTBOX_KINDS.has(kind)) {
    return isLeonessaPrivacyWebhooksEnabled() ? "pending" : "skipped_disabled";
  }
  return isLeonessaWebhooksEnabled() ? "pending" : "skipped_disabled";
}

export const PRIVACY_OUTBOX_KINDS = new Set([
  "roster.updated",
  "player.visibility_updated",
  "player.erased",
]);

type Executor = {
  insert: ReturnType<typeof getDb>["insert"];
  update: ReturnType<typeof getDb>["update"];
  select: ReturnType<typeof getDb>["select"];
};

export async function enqueueOutbox(db: Executor, row: OutboxInsert) {
  const status = initialOutboxStatus(row.target, row.kind);
  const [created] = await db
    .insert(integrationOutbox)
    .values({
      ...row,
      status,
      nextAttemptAt: status === "pending" ? new Date() : null,
    })
    .onConflictDoNothing({ target: integrationOutbox.idempotencyKey })
    .returning();
  return created ?? null;
}

export async function markOutboxSending(id: string) {
  const [row] = await getDb()
    .update(integrationOutbox)
    .set({ status: "sending" })
    .where(and(eq(integrationOutbox.id, id), inArray(integrationOutbox.status, ["pending", "failed"])))
    .returning();
  return row ?? null;
}

export async function markOutboxSent(id: string) {
  await getDb()
    .update(integrationOutbox)
    .set({
      status: "sent",
      sentAt: new Date(),
      lastErrorCode: null,
      lastErrorDetail: null,
      nextAttemptAt: null,
    })
    .where(eq(integrationOutbox.id, id));
}

export async function markOutboxResult(
  id: string,
  result: {
    status: Exclude<OutboxStatus, "pending" | "sending">;
    errorCode?: string | null;
    errorDetail?: string | null;
    attempts: number;
  },
) {
  const nextAttemptAt =
    result.status === "failed"
      ? new Date(Date.now() + backoffMs(result.attempts))
      : null;
  await getDb()
    .update(integrationOutbox)
    .set({
      status: result.status,
      attempts: result.attempts,
      lastErrorCode: result.errorCode ?? null,
      lastErrorDetail: result.errorDetail ?? null,
      nextAttemptAt,
      sentAt: result.status === "sent" ? new Date() : undefined,
    })
    .where(eq(integrationOutbox.id, id));
}

export async function loadDueOutbox(limit: number) {
  const now = new Date();
  return getDb()
    .select()
    .from(integrationOutbox)
    .where(
      and(
        inArray(integrationOutbox.status, ["pending", "failed"]),
        or(sql`${integrationOutbox.nextAttemptAt} is null`, lte(integrationOutbox.nextAttemptAt, now)),
      ),
    )
    .orderBy(asc(integrationOutbox.createdAt))
    .limit(limit);
}

export function outboxRowMatchesCities(
  row: { aggregateType: string; aggregateId: string },
  allowed: { competition: Set<string>; matchday: Set<string>; match: Set<string> },
): boolean {
  if (row.aggregateType === "competition") return allowed.competition.has(row.aggregateId);
  if (row.aggregateType === "matchday") return allowed.matchday.has(row.aggregateId);
  if (row.aggregateType === "match") return allowed.match.has(row.aggregateId);
  return false;
}

export async function listOutbox(limit = 80, options?: { cityIds?: string[] }) {
  const db = getDb();
  if (options?.cityIds) {
    if (options.cityIds.length === 0) return [];
    const competitionRows = await db
      .select({ id: competitions.id })
      .from(competitions)
      .where(inArray(competitions.cityId, options.cityIds));
    const competitionIds = competitionRows.map((row) => row.id);
    if (competitionIds.length === 0) return [];
    const matchdayRows = await db
      .select({ id: matchdays.id })
      .from(matchdays)
      .where(inArray(matchdays.competitionId, competitionIds));
    const matchRows = await db
      .select({ id: matches.id })
      .from(matches)
      .where(inArray(matches.competitionId, competitionIds));
    const allowed = {
      competition: new Set(competitionIds),
      matchday: new Set(matchdayRows.map((row) => row.id)),
      match: new Set(matchRows.map((row) => row.id)),
    };
    const clauses = [
      allowed.competition.size > 0
        ? and(
            eq(integrationOutbox.aggregateType, "competition"),
            inArray(integrationOutbox.aggregateId, [...allowed.competition]),
          )
        : undefined,
      allowed.matchday.size > 0
        ? and(
            eq(integrationOutbox.aggregateType, "matchday"),
            inArray(integrationOutbox.aggregateId, [...allowed.matchday]),
          )
        : undefined,
      allowed.match.size > 0
        ? and(eq(integrationOutbox.aggregateType, "match"), inArray(integrationOutbox.aggregateId, [...allowed.match]))
        : undefined,
    ].filter((clause): clause is NonNullable<typeof clause> => Boolean(clause));
    if (clauses.length === 0) return [];
    const visibility = clauses.length === 1 ? clauses[0] : or(...clauses);
    return db
      .select()
      .from(integrationOutbox)
      .where(visibility)
      .orderBy(sql`${integrationOutbox.createdAt} desc`)
      .limit(limit);
  }
  return db
    .select()
    .from(integrationOutbox)
    .orderBy(sql`${integrationOutbox.createdAt} desc`)
    .limit(limit);
}

export async function retryFailedOutbox() {
  const now = new Date();
  await getDb()
    .update(integrationOutbox)
    .set({ status: "pending", nextAttemptAt: now })
    .where(inArray(integrationOutbox.status, ["failed", "pending"]));
}

export async function supersedeOlderSkipped(target: OutboxTarget, aggregateId: string, keepId: string) {
  await getDb()
    .update(integrationOutbox)
    .set({ status: "superseded" })
    .where(
      and(
        eq(integrationOutbox.target, target),
        eq(integrationOutbox.aggregateId, aggregateId),
        eq(integrationOutbox.status, "skipped_disabled"),
        sql`${integrationOutbox.id} <> ${keepId}`,
      ),
    );
}

export function latestSkippedPerAggregate<T extends { aggregateId: string; createdAt: Date; sourceVersion: number | null }>(
  rows: T[],
): T[] {
  const best = new Map<string, T>();
  for (const row of rows) {
    const current = best.get(row.aggregateId);
    if (!current) {
      best.set(row.aggregateId, row);
      continue;
    }
    const currentVersion = current.sourceVersion ?? -1;
    const nextVersion = row.sourceVersion ?? -1;
    if (nextVersion > currentVersion || (nextVersion === currentVersion && row.createdAt > current.createdAt)) {
      best.set(row.aggregateId, row);
    }
  }
  return [...best.values()];
}

export async function activateLatestSkipped(target: OutboxTarget) {
  const skipped = await getDb()
    .select()
    .from(integrationOutbox)
    .where(and(eq(integrationOutbox.target, target), eq(integrationOutbox.status, "skipped_disabled")));
  const latest = latestSkippedPerAggregate(skipped);
  const keepIds = new Set(latest.map((row) => row.id));
  for (const row of skipped) {
    if (!keepIds.has(row.id)) {
      await getDb()
        .update(integrationOutbox)
        .set({ status: "superseded" })
        .where(eq(integrationOutbox.id, row.id));
    }
  }
  if (keepIds.size > 0) {
    await getDb()
      .update(integrationOutbox)
      .set({ status: "pending", nextAttemptAt: new Date() })
      .where(
        and(
          eq(integrationOutbox.target, target),
          inArray(integrationOutbox.id, [...keepIds]),
        ),
      );
  }
  return keepIds.size;
}
