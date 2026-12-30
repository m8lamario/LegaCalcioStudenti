import { asc, eq, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { pendingBlobDeletions } from "@/db/schema";
import { defaultDeleteBlob } from "@/lib/blob-photos";
import { isOutboxRetryCronEnabled } from "@/lib/integrations/flags";
import { deliverDueOutbox } from "@/lib/integrations/deliver";

export function authorizeCronRequest(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return header === `Bearer ${secret}`;
}

export async function retryPendingBlobDeletions(limit = 20, deleteBlob = defaultDeleteBlob) {
  const now = new Date();
  const rows = await getDb()
    .select()
    .from(pendingBlobDeletions)
    .where(lte(pendingBlobDeletions.nextAttemptAt, now))
    .orderBy(asc(pendingBlobDeletions.createdAt))
    .limit(limit);
  let deleted = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await deleteBlob(row.blobUrl || row.pathname || "");
      await getDb().delete(pendingBlobDeletions).where(eq(pendingBlobDeletions.id, row.id));
      deleted += 1;
    } catch (error) {
      failed += 1;
      const lastError = error instanceof Error ? error.message : String(error);
      await getDb()
        .update(pendingBlobDeletions)
        .set({
          attempts: row.attempts + 1,
          lastError,
          nextAttemptAt: new Date(Date.now() + Math.min(3_600_000, 30_000 * (row.attempts + 1))),
        })
        .where(eq(pendingBlobDeletions.id, row.id));
    }
  }
  return { attempted: rows.length, deleted, failed };
}

export async function runOutboxRetryJob() {
  if (!isOutboxRetryCronEnabled()) {
    return { ok: true as const, disabled: true as const, delivered: 0, blobs: { attempted: 0, deleted: 0, failed: 0 } };
  }
  const delivered = await deliverDueOutbox(25);
  const blobs = await retryPendingBlobDeletions(20);
  return { ok: true as const, disabled: false as const, delivered, blobs };
}

