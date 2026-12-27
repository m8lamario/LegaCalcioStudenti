import { describe, expect, it } from "vitest";
import {
  buildSigningString,
  HMAC_MAX_SKEW_SECONDS,
  HMAC_NONCE_TTL_SECONDS,
  isTimestampFresh,
  signHmacSha256,
  verifyHmacSha256,
} from "./hmac";

const SECRET = "ci-fake-hmac-secret-piattaforma-lcs-32b";

describe("HMAC S2S compatibile con lcs-pass", () => {
  it("verifies a valid signature", () => {
    const signing = buildSigningString({
      timestamp: "1700000000",
      nonce: "abc",
      method: "POST",
      pathWithQuery: "/api/v1/passes/sync",
      rawBody: "{}",
    });
    const sig = signHmacSha256(SECRET, signing);
    expect(verifyHmacSha256([SECRET], signing, sig)).toBe(true);
  });

  it("matches the known lcs-pass vector", () => {
    const signing = buildSigningString({
      timestamp: "1700000000",
      nonce: "abc",
      method: "POST",
      pathWithQuery: "/api/v1/passes/sync",
      rawBody: "{}",
    });
    expect(signing.split(".")).toHaveLength(5);
    expect(signing.startsWith("1700000000.abc.POST./api/v1/passes/sync.")).toBe(true);
    expect(signing.endsWith("44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a")).toBe(
      true,
    );
  });

  it("rejects an altered body", () => {
    const signing = buildSigningString({
      timestamp: "1700000000",
      nonce: "abc",
      method: "POST",
      pathWithQuery: "/api/v1/passes/sync",
      rawBody: "{}",
    });
    const sig = signHmacSha256(SECRET, signing);
    const other = buildSigningString({
      timestamp: "1700000000",
      nonce: "abc",
      method: "POST",
      pathWithQuery: "/api/v1/passes/sync",
      rawBody: '{"x":1}',
    });
    expect(verifyHmacSha256([SECRET], other, sig)).toBe(false);
  });

  it("detects timestamp drift beyond 300s", () => {
    const now = 1_700_000_000;
    expect(isTimestampFresh(now, now)).toBe(true);
    expect(isTimestampFresh(now - 300, now)).toBe(true);
    expect(isTimestampFresh(now - 301, now)).toBe(false);
  });

  it("keeps nonces long enough that a +skew timestamp cannot be replayed", () => {
    expect(HMAC_NONCE_TTL_SECONDS).toBe(660);
    expect(HMAC_NONCE_TTL_SECONDS).toBeGreaterThanOrEqual(2 * HMAC_MAX_SKEW_SECONDS);
  });
});
