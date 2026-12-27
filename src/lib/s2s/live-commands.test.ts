import { describe, expect, it } from "vitest";
import { handleLeonessaLiveCommands } from "./live-commands";

describe("comandi live dall'app", () => {
  it("risponde 401 senza firma", async () => {
    const response = await handleLeonessaLiveCommands(
      new Request("http://localhost/api/v1/live/commands", { method: "POST", body: "{}" }),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: { code: "UNAUTHENTICATED" } });
  });

  it("resta disattivato anche se gli header HMAC sono presenti", async () => {
    const response = await handleLeonessaLiveCommands(
      new Request("http://localhost/api/v1/live/commands", {
        method: "POST",
        headers: {
          "x-lcs-service-id": "leonessa-app",
          "x-lcs-timestamp": String(Math.floor(Date.now() / 1000)),
          "x-lcs-nonce": "aa".repeat(16),
          "x-lcs-signature": "ab".repeat(32),
          "idempotency-key": "k",
        },
        body: JSON.stringify({ matchId: "x" }),
      }),
    );
    const body = await response.json();
    expect(response.status).toBe(503);
    expect(body).toEqual({ error: { code: "INTEGRATION_DISABLED" } });
  });
});
