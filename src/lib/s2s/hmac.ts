import { createHash, createHmac, randomBytes } from "node:crypto";
import { timingSafeEqualHex } from "./timing";

export const HMAC_MAX_SKEW_SECONDS = 300;
export const HMAC_NONCE_TTL_SECONDS = 2 * HMAC_MAX_SKEW_SECONDS + 60;
export const HMAC_BODY_MAX_BYTES = 16 * 1024;
export const LCS_PASS_MATCHDAY_BODY_MAX_BYTES = 64 * 1024;
export const LCS_SERVICE_ID = "lega-calcio-studenti";
export const LEONESSA_SERVICE_ID = "leonessa-app";
export const PIATTAFORMA_LCS_SERVICE_ID = "piattaforma-lcs";

export const S2S_SERVICE_IDS = [LEONESSA_SERVICE_ID, PIATTAFORMA_LCS_SERVICE_ID] as const;
export type S2SServiceId = (typeof S2S_SERVICE_IDS)[number];

export function isKnownS2SServiceId(value: string): value is S2SServiceId {
  return (S2S_SERVICE_IDS as readonly string[]).includes(value);
}

export function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function buildSigningString(params: {
  timestamp: string;
  nonce: string;
  method: string;
  pathWithQuery: string;
  rawBody: Buffer | string;
}): string {
  const bodyHash = sha256Hex(params.rawBody);
  return `${params.timestamp}.${params.nonce}.${params.method}.${params.pathWithQuery}.${bodyHash}`;
}

export function signHmacSha256(secret: string, signingString: string): string {
  return createHmac("sha256", secret).update(signingString).digest("hex");
}

export function verifyHmacSha256(
  secrets: string[],
  signingString: string,
  signatureHex: string,
): boolean {
  if (!/^[0-9a-f]+$/i.test(signatureHex) || signatureHex.length % 2 !== 0) {
    return false;
  }
  const normalized = signatureHex.toLowerCase();
  for (const secret of secrets) {
    const expected = signHmacSha256(secret, signingString);
    if (timingSafeEqualHex(expected, normalized)) {
      return true;
    }
  }
  return false;
}

export function parseUnixTimestamp(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function isTimestampFresh(
  unixSeconds: number,
  nowSeconds = Math.floor(Date.now() / 1000),
  skew = HMAC_MAX_SKEW_SECONDS,
): boolean {
  return Math.abs(nowSeconds - unixSeconds) <= skew;
}

export function newNonce(): string {
  return randomBytes(16).toString("hex");
}

export function unixTimestampSeconds(now = Date.now()): string {
  return String(Math.floor(now / 1000));
}

export function signOutgoingRequest(params: {
  secret: string;
  method: string;
  pathWithQuery: string;
  rawBody: Buffer | string;
  timestamp?: string;
  nonce?: string;
}): { timestamp: string; nonce: string; signature: string } {
  const timestamp = params.timestamp ?? unixTimestampSeconds();
  const nonce = params.nonce ?? newNonce();
  const signingString = buildSigningString({
    timestamp,
    nonce,
    method: params.method.toUpperCase(),
    pathWithQuery: params.pathWithQuery,
    rawBody: params.rawBody,
  });
  return {
    timestamp,
    nonce,
    signature: signHmacSha256(params.secret, signingString),
  };
}

export function s2sHeaders(params: {
  serviceId: string;
  timestamp: string;
  nonce: string;
  signature: string;
  idempotencyKey?: string | null;
}): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-lcs-service-id": params.serviceId,
    "x-lcs-timestamp": params.timestamp,
    "x-lcs-nonce": params.nonce,
    "x-lcs-signature": params.signature,
  };
  if (params.idempotencyKey) {
    headers["idempotency-key"] = params.idempotencyKey;
  }
  return headers;
}
