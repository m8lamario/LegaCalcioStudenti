import { afterEach, describe, expect, it } from "vitest";
import { LCS_SERVICE_ID, signHmacSha256, buildSigningString } from "@/lib/s2s/hmac";
import { createPiattaformaClient } from "./client";
import { chunkArray, IMPORT_ACK_CHUNK_SIZE, PIATTAFORMA_S2S_PREFIX, type AckMember } from "./types";

const SECRET = "ci-fake-piattaforma-outbound-secret-32b!!";
const BASE = "https://piattaforma.example.test";

function member(index: number): AckMember {
  return {
    externalUserId: `user-${index}`,
    registrationId: `reg-${index}`,
    category: "PLAYER",
    sourceVersion: index + 1,
  };
}

describe("piattaforma-lcs client", () => {
  afterEach(() => {
    delete process.env.PIATTAFORMA_LCS_BASE_URL;
    delete process.env.PIATTAFORMA_LCS_S2S_SECRET;
  });

  it("chunks ack/unack at max 100 members", () => {
    const members = Array.from({ length: 250 }, (_, index) => member(index));
    const chunks = chunkArray(members, IMPORT_ACK_CHUNK_SIZE);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]).toHaveLength(100);
    expect(chunks[1]).toHaveLength(100);
    expect(chunks[2]).toHaveLength(50);
  });

  it("signs HMAC and calls the real piattaforma-lcs paths", async () => {
    const calls: { url: string; method: string; headers: Headers; body: string | null }[] = [];
    const fetchMock: typeof fetch = async (input, init) => {
      const request = new Request(input, init);
      calls.push({
        url: request.url,
        method: request.method,
        headers: request.headers,
        body: init?.body ? String(init.body) : null,
      });
      return new Response(JSON.stringify({ editions: [], nextCursor: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const client = createPiattaformaClient({
      fetch: fetchMock,
      baseUrl: BASE,
      secret: SECRET,
      serviceId: LCS_SERVICE_ID,
    });
    await client.listEditions({ activeOnly: true, cursor: "x", limit: 10 });
    expect(calls[0]?.url).toBe(
      `${BASE}${PIATTAFORMA_S2S_PREFIX}/editions?activeOnly=true&cursor=x&limit=10`,
    );
    expect(calls[0]?.headers.get("x-lcs-service-id")).toBe(LCS_SERVICE_ID);
    expect(calls[0]?.headers.get("x-lcs-signature")).toMatch(/^[0-9a-f]+$/);
    const timestamp = calls[0]!.headers.get("x-lcs-timestamp")!;
    const nonce = calls[0]!.headers.get("x-lcs-nonce")!;
    const path = `${PIATTAFORMA_S2S_PREFIX}/editions?activeOnly=true&cursor=x&limit=10`;
    const expected = signHmacSha256(
      SECRET,
      buildSigningString({ timestamp, nonce, method: "GET", pathWithQuery: path, rawBody: "" }),
    );
    expect(calls[0]?.headers.get("x-lcs-signature")).toBe(expected);
  });

  it("posts import-ack in automatic chunks of 100", async () => {
    const bodies: unknown[] = [];
    const fetchMock: typeof fetch = async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ applied: true, accepted: 100, rejected: [] }), { status: 200 });
    };
    const client = createPiattaformaClient({ fetch: fetchMock, baseUrl: BASE, secret: SECRET });
    const result = await client.importAckAll(
      "ed-1",
      Array.from({ length: 120 }, (_, index) => member(index)),
    );
    expect(bodies).toHaveLength(2);
    expect((bodies[0] as { members: unknown[] }).members).toHaveLength(100);
    expect((bodies[1] as { members: unknown[] }).members).toHaveLength(20);
    expect(result.chunks).toBe(2);
    expect(result.accepted).toBe(200);
  });

  it("posts import-unack in chunks of 100", async () => {
    const urls: string[] = [];
    const fetchMock: typeof fetch = async (input, init) => {
      urls.push(String(input));
      JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify({ applied: true, accepted: 1, rejected: [] }), { status: 200 });
    };
    const client = createPiattaformaClient({ fetch: fetchMock, baseUrl: BASE, secret: SECRET });
    await client.importUnackAll("ed-1", Array.from({ length: 101 }, (_, index) => member(index)));
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain(`${PIATTAFORMA_S2S_PREFIX}/roster/import-unack`);
  });

  it("uses account-link paths from the real contract", async () => {
    const urls: string[] = [];
    const fetchMock: typeof fetch = async (input) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ result: "not_matched" }), { status: 200 });
    };
    const client = createPiattaformaClient({ fetch: fetchMock, baseUrl: BASE, secret: SECRET });
    await client.matchAccount({
      leagueAccountId: "11111111-1111-4111-8111-111111111111",
      editionId: "ed",
      email: "player@example.test",
      emailVerified: true,
    });
    await client.requestOtp({
      leagueAccountId: "11111111-1111-4111-8111-111111111111",
      registrationId: "reg",
      editionId: "ed",
    });
    expect(urls[0]).toContain(`${PIATTAFORMA_S2S_PREFIX}/account-links/match`);
    expect(urls[1]).toContain(`${PIATTAFORMA_S2S_PREFIX}/account-links/otp/request`);
  });
});
