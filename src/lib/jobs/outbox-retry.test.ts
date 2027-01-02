import { afterEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/db";
import { deliverDueOutbox } from "@/lib/integrations/deliver";
import { GET as getOutboxRetry } from "@/app/api/jobs/outbox-retry/route";
import { runOutboxRetryJob } from "./outbox-retry";

vi.mock("@/db", () => ({
  getDb: vi.fn(() => {
    throw new Error("Neon should not be contacted");
  }),
}));

vi.mock("@/lib/integrations/deliver", () => ({
  deliverDueOutbox: vi.fn(),
}));

describe("outbox-retry cron", () => {
  const previousFlag = process.env.OUTBOX_RETRY_CRON_ENABLED;
  const previousSecret = process.env.CRON_SECRET;

  afterEach(() => {
    process.env.OUTBOX_RETRY_CRON_ENABLED = previousFlag;
    process.env.CRON_SECRET = previousSecret;
    vi.mocked(getDb).mockClear();
    vi.mocked(deliverDueOutbox).mockClear();
  });

  it("is a no-op without DB when OUTBOX_RETRY_CRON_ENABLED is off", async () => {
    process.env.OUTBOX_RETRY_CRON_ENABLED = "false";
    const result = await runOutboxRetryJob();
    expect(result).toEqual({
      ok: true,
      disabled: true,
      delivered: 0,
      blobs: { attempted: 0, deleted: 0, failed: 0 },
    });
    expect(getDb).not.toHaveBeenCalled();
    expect(deliverDueOutbox).not.toHaveBeenCalled();
  });

  it("returns 503 on the route without touching the database", async () => {
    process.env.CRON_SECRET = "cron-test-secret";
    process.env.OUTBOX_RETRY_CRON_ENABLED = "false";
    const response = await getOutboxRetry(
      new Request("http://localhost/api/jobs/outbox-retry", {
        headers: { authorization: "Bearer cron-test-secret" },
      }),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: "INTEGRATION_DISABLED" } });
    expect(getDb).not.toHaveBeenCalled();
    expect(deliverDueOutbox).not.toHaveBeenCalled();
  });
});
