import { isLcsPassSyncEnabled, isLeonessaWebhooksEnabled } from "./flags";
import { putLcsPassMatchday, type DeliveryResult } from "./lcs-pass";
import { postLeonessaWebhook } from "./leonessa-webhook";
import {
  loadDueOutbox,
  markOutboxResult,
  markOutboxSending,
  markOutboxSent,
  OUTBOX_MAX_ATTEMPTS,
  type OutboxStatus,
} from "./outbox";

function classifyLcsPass(result: DeliveryResult, attempts: number): {
  status: Exclude<OutboxStatus, "pending" | "sending">;
  errorCode?: string;
} {
  if (result.ok) return { status: "sent" };
  const code = result.code;
  if (code === "INVALID_PAYLOAD" || code === "FORBIDDEN" || code === "IDEMPOTENCY_CONFLICT") {
    return { status: "dead", errorCode: code };
  }
  if (result.status === 409 && code === "SOURCE_VERSION_STALE") {
    return { status: "superseded", errorCode: code };
  }
  if (result.status === 409) {
    return { status: "dead", errorCode: code ?? "CONFLICT" };
  }
  if (attempts >= OUTBOX_MAX_ATTEMPTS) {
    return { status: "dead", errorCode: code ?? "MAX_ATTEMPTS" };
  }
  if (result.status === 401 || result.status === 404 || result.status === 429 || result.status >= 500 || result.networkError) {
    return { status: "failed", errorCode: code ?? (result.networkError ? "NETWORK" : `HTTP_${result.status}`) };
  }
  return { status: "failed", errorCode: code ?? `HTTP_${result.status}` };
}

async function deliverRow(row: typeof import("@/db/schema").integrationOutbox.$inferSelect) {
  const locked = await markOutboxSending(row.id);
  if (!locked) return;

  if (locked.target === "lcs_pass" && !isLcsPassSyncEnabled()) {
    await markOutboxResult(locked.id, {
      status: "skipped_disabled",
      attempts: locked.attempts,
    });
    return;
  }
  if (locked.target === "leonessa_app" && !isLeonessaWebhooksEnabled()) {
    await markOutboxResult(locked.id, {
      status: "skipped_disabled",
      attempts: locked.attempts,
    });
    return;
  }

  const attempts = locked.attempts + 1;
  let result: DeliveryResult;
  if (locked.target === "lcs_pass") {
    if (locked.kind !== "matchday.upsert") {
      await markOutboxResult(locked.id, {
        status: "dead",
        errorCode: "UNKNOWN_KIND",
        attempts,
      });
      return;
    }
    result = await putLcsPassMatchday({
      externalMatchdayId: locked.aggregateId,
      rawBody: locked.payload,
      idempotencyKey: locked.idempotencyKey,
    });
  } else {
    result = await postLeonessaWebhook({
      rawBody: locked.payload,
      idempotencyKey: locked.idempotencyKey,
    });
  }

  if (locked.target === "leonessa_app") {
    if (result.ok) {
      await markOutboxSent(locked.id);
      return;
    }
    await markOutboxResult(locked.id, {
      status: attempts >= OUTBOX_MAX_ATTEMPTS ? "dead" : "failed",
      errorCode: result.code ?? (result.networkError ? "NETWORK" : `HTTP_${result.status}`),
      attempts,
    });
    return;
  }

  const classified = classifyLcsPass(result, attempts);
  if (classified.status === "sent") {
    await markOutboxSent(locked.id);
    return;
  }
  await markOutboxResult(locked.id, {
    status: classified.status,
    errorCode: classified.errorCode,
    errorDetail: result.networkError ? "network" : undefined,
    attempts,
  });
}

export async function deliverDueOutbox(limit = 10) {
  const rows = await loadDueOutbox(limit);
  for (const row of rows) {
    await deliverRow(row);
  }
  return rows.length;
}
