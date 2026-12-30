import { afterEach, describe, expect, it, vi } from "vitest";
import {
  withLeonessaS2S,
  withLeonessaRosterS2S,
  withPiattaformaS2S,
  assertServiceAllowed,
} from "./auth";
import { S2SError } from "./errors";
import {
  buildSigningString,
  signHmacSha256,
  newNonce,
  unixTimestampSeconds,
} from "./hmac";

const { inboxInserts } = vi.hoisted(() => ({
  inboxInserts: [] as Record<string, unknown>[],
}));

vi.mock("@/db", () => ({
  getDb() {
    return {
      insert() {
        return {
          async values(row: Record<string, unknown>) {
            if ("idempotencyKey" in row) inboxInserts.push(row);
          },
        };
      },
      select() {
        return {
          from() {
            return {
              where() {
                return {
                  async limit() {
                    return [];
                  },
                };
              },
            };
          },
        };
      },
    };
  },
}));

const LEONESSA_SECRET = "ci-fake-leonessa-hmac-secret-32bytes!!";
const PIATTAFORMA_SECRET = "ci-fake-piattaforma-hmac-secret-32b";

const ORIGINAL_SECRETS = process.env.LCS_S2S_HMAC_SECRETS_JSON;
const ORIGINAL_EVENTS = process.env.PIATTAFORMA_LCS_EVENTS_ENABLED;
const ORIGINAL_LEONESSA = process.env.LEONESSA_S2S_ENABLED;
const ORIGINAL_ROSTER = process.env.LEONESSA_ROSTER_S2S_ENABLED;
const ORIGINAL_WEBHOOKS = process.env.LEONESSA_WEBHOOKS_ENABLED;

function signedRequest(input: {
  url: string;
  method?: string;
  serviceId: "leonessa-app" | "piattaforma-lcs";
  secret: string;
  body?: string;
  idempotencyKey?: string;
  omitIdempotencyKey?: boolean;
}) {
  const method = input.method ?? "POST";
  const body = input.body ?? "{}";
  const url = new URL(input.url);
  const timestamp = unixTimestampSeconds();
  const nonce = newNonce();
  const signingString = buildSigningString({
    timestamp,
    nonce,
    method,
    pathWithQuery: url.pathname + url.search,
    rawBody: body,
  });
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-lcs-service-id": input.serviceId,
    "x-lcs-timestamp": timestamp,
    "x-lcs-nonce": nonce,
    "x-lcs-signature": signHmacSha256(input.secret, signingString),
  };
  if (method !== "GET" && !input.omitIdempotencyKey) {
    headers["idempotency-key"] = input.idempotencyKey ?? "idem-1";
  }
  return new Request(input.url, { method, headers, body: method === "GET" ? undefined : body });
}

describe("allowlist S2S per-servizio", () => {
  afterEach(() => {
    process.env.LCS_S2S_HMAC_SECRETS_JSON = ORIGINAL_SECRETS;
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = ORIGINAL_EVENTS;
    process.env.LEONESSA_S2S_ENABLED = ORIGINAL_LEONESSA;
    process.env.LEONESSA_ROSTER_S2S_ENABLED = ORIGINAL_ROSTER;
    process.env.LEONESSA_WEBHOOKS_ENABLED = ORIGINAL_WEBHOOKS;
    inboxInserts.length = 0;
  });

  it("rejects a known service that is not on the endpoint allowlist", () => {
    expect(() => assertServiceAllowed("leonessa-app", ["piattaforma-lcs"])).toThrow(S2SError);
    try {
      assertServiceAllowed("leonessa-app", ["piattaforma-lcs"]);
    } catch (error) {
      expect(error).toBeInstanceOf(S2SError);
      expect((error as S2SError).code).toBe("FORBIDDEN");
      expect((error as S2SError).status).toBe(403);
    }
  });

  it("rejects an unknown service as unauthenticated", () => {
    try {
      assertServiceAllowed("lcs-pass", ["piattaforma-lcs"]);
    } catch (error) {
      expect((error as S2SError).code).toBe("UNAUTHENTICATED");
    }
  });

  it("returns 403 when leonessa-app calls the piattaforma events wrapper", async () => {
    process.env.LCS_S2S_HMAC_SECRETS_JSON = JSON.stringify({
      "leonessa-app": { current: LEONESSA_SECRET },
      "piattaforma-lcs": { current: PIATTAFORMA_SECRET },
    });
    process.env.PIATTAFORMA_LCS_EVENTS_ENABLED = "true";
    const response = await withPiattaformaS2S(
      signedRequest({
        url: "http://localhost/api/v1/ecosystem/events",
        serviceId: "leonessa-app",
        secret: LEONESSA_SECRET,
      }),
      async () => new Response("should-not-run"),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: { code: "FORBIDDEN" } });
  });

  it("returns 403 when piattaforma-lcs calls a leonessa endpoint", async () => {
    process.env.LCS_S2S_HMAC_SECRETS_JSON = JSON.stringify({
      "leonessa-app": { current: LEONESSA_SECRET },
      "piattaforma-lcs": { current: PIATTAFORMA_SECRET },
    });
    process.env.LEONESSA_S2S_ENABLED = "true";
    const response = await withLeonessaS2S(
      signedRequest({
        url: "http://localhost/api/v1/live/commands",
        serviceId: "piattaforma-lcs",
        secret: PIATTAFORMA_SECRET,
      }),
      async () => new Response("should-not-run"),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: { code: "FORBIDDEN" } });
  });

  it("accepts read-only POST without Idempotency-Key and does not cache in s2s_inbox", async () => {
    process.env.LCS_S2S_HMAC_SECRETS_JSON = JSON.stringify({
      "leonessa-app": { current: LEONESSA_SECRET },
      "piattaforma-lcs": { current: PIATTAFORMA_SECRET },
    });
    process.env.LEONESSA_ROSTER_S2S_ENABLED = "true";
    process.env.LEONESSA_WEBHOOKS_ENABLED = "true";

    let handlerCalls = 0;
    const handler = async () => {
      handlerCalls += 1;
      return new Response(JSON.stringify({ ok: true, n: handlerCalls }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const first = await withLeonessaRosterS2S(
      signedRequest({
        url: "http://localhost/api/v1/account-links/players",
        serviceId: "leonessa-app",
        secret: LEONESSA_SECRET,
        omitIdempotencyKey: true,
      }),
      handler,
      { readOnly: true },
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true, n: 1 });

    const second = await withLeonessaRosterS2S(
      signedRequest({
        url: "http://localhost/api/v1/account-links/players",
        serviceId: "leonessa-app",
        secret: LEONESSA_SECRET,
        idempotencyKey: "stale-consent-key",
      }),
      handler,
      { readOnly: true },
    );
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ ok: true, n: 2 });
    expect(handlerCalls).toBe(2);
    expect(inboxInserts).toEqual([]);
  });

  it("rejects mutating POST without Idempotency-Key", async () => {
    process.env.LCS_S2S_HMAC_SECRETS_JSON = JSON.stringify({
      "leonessa-app": { current: LEONESSA_SECRET },
    });
    process.env.LEONESSA_ROSTER_S2S_ENABLED = "true";
    process.env.LEONESSA_WEBHOOKS_ENABLED = "true";

    const response = await withLeonessaRosterS2S(
      signedRequest({
        url: "http://localhost/api/v1/competitions/cup-1/roster",
        serviceId: "leonessa-app",
        secret: LEONESSA_SECRET,
        omitIdempotencyKey: true,
      }),
      async () => new Response("should-not-run"),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: "INVALID_PAYLOAD" } });
    expect(inboxInserts).toEqual([]);
  });
});
