import { LCS_SERVICE_ID, signOutgoingRequest, s2sHeaders } from "@/lib/s2s/hmac";
import { lcsPassBaseUrl, lcsPassHmacSecret } from "./flags";

export type DeliveryResult = {
  ok: boolean;
  status: number;
  code?: string;
  retryAfter?: number;
  networkError?: boolean;
};

function parseErrorCode(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: string } };
    return parsed.error?.code;
  } catch {
    return undefined;
  }
}

export async function putLcsPassMatchday(params: {
  externalMatchdayId: string;
  rawBody: string;
  idempotencyKey: string;
  timeoutMs?: number;
}): Promise<DeliveryResult> {
  const base = lcsPassBaseUrl();
  const secret = lcsPassHmacSecret();
  if (!base || !secret) {
    return { ok: false, status: 503, code: "INTEGRATION_MISCONFIGURED" };
  }

  const pathWithQuery = `/api/v1/matchdays/${params.externalMatchdayId}`;
  const signed = signOutgoingRequest({
    secret,
    method: "PUT",
    pathWithQuery,
    rawBody: params.rawBody,
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 4000);
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}${pathWithQuery}`, {
      method: "PUT",
      headers: s2sHeaders({
        serviceId: LCS_SERVICE_ID,
        timestamp: signed.timestamp,
        nonce: signed.nonce,
        signature: signed.signature,
        idempotencyKey: params.idempotencyKey,
      }),
      body: params.rawBody,
      signal: controller.signal,
    });
    const text = await response.text();
    const retryAfterRaw = response.headers.get("retry-after");
    return {
      ok: response.ok,
      status: response.status,
      code: parseErrorCode(text),
      retryAfter: retryAfterRaw ? Number.parseInt(retryAfterRaw, 10) : undefined,
    };
  } catch {
    return { ok: false, status: 0, networkError: true };
  } finally {
    clearTimeout(timer);
  }
}
